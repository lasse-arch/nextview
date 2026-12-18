import "server-only";

/*
 * Pull requests from Arpo (the kode-agent, lib/actions/kode-agent.ts, and the
 * design-agent, lib/actions/design-agent.ts): a new
 * branch with the files, and a pull request one of us reviews and merges -
 * nothing reaches a page before that. GITHUB_TOKEN is a fine-grained token
 * for this one repository with Contents and Pull requests (read and write),
 * nothing else; GITHUB_REPO is "owner/name". Both only in Vercel. The token
 * never leaves the server, and GitHub's errors are passed on without it.
 */

const API = "https://api.github.com";

const repo = () => process.env.GITHUB_REPO ?? "";
export const githubReady = () => Boolean(process.env.GITHUB_TOKEN && /^[\w.-]+\/[\w.-]+$/.test(repo()));

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}/repos/${repo()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "arpo", ...(init.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const body = (await res.json().catch(() => null)) as (T & { message?: string }) | null;
  if (!res.ok) throw new Error(`GitHub svarede ${res.status}: ${body?.message ?? "ukendt fejl"}`);
  return body as T;
}

const SAFE_PATH = /^site-engine\/sites\/[a-z0-9-]{1,60}\/kode\/[A-Z][A-Za-z0-9]{1,40}\.astro$/;
const SAFE_BRANCH = /^kode\/[a-z0-9-]{1,100}$/;
/**
 * The files the design-agent may change: a skin's stylesheet, script and drawings, and the engine's blocks and
 * stylesheet. Never the schema, the layout (the Content-Security-Policy lives there), the middleware or the rules.
 */
// Never the head (tracking, consent) or the consent banner: those are legal texts and measuring, set by hand.
export const DESIGN_PATH = /^site-engine\/(?!.*\/(Head|Consent)\.astro$)(skins\/[a-z0-9-]{1,40}\/skin\.(css|js)|src\/skins\/[a-z0-9-]{1,40}\/(sections\/)?[A-Za-z0-9_-]{1,60}\.(astro|ts)|src\/components\/(blocks\/|lead\/)?[A-Za-z0-9_-]{1,60}\.astro|src\/styles\/engine\.css)$/;
const DESIGN_BRANCH = /^design\/[a-z0-9-]{1,100}$/;

export type PullRequest = { number: number; url: string; title: string; state: "open" | "merged" | "closed"; branch: string; at: string };

/** A branch from main with the files, and a pull request for it. Only paths in a site's kode folder (kode/ branches) or the design files (design/ branches). */
export async function openPullRequest(opts: { branch: string; files: { path: string; content: string }[]; title: string; body: string }): Promise<PullRequest> {
  if (!githubReady()) throw new Error("GitHub er ikke sat op (GITHUB_TOKEN og GITHUB_REPO i Vercel).");
  const design = DESIGN_BRANCH.test(opts.branch);
  if (!design && !SAFE_BRANCH.test(opts.branch)) throw new Error("Ugyldigt grennavn.");
  for (const f of opts.files)
    if (design ? !DESIGN_PATH.test(f.path) : !SAFE_PATH.test(f.path)) throw new Error(design ? `Design-agenten må ikke ændre ${f.path}` : `Kode-agenten må kun skrive i en kode-mappe: ${f.path}`);
  const main = await gh<{ object: { sha: string } }>("/git/ref/heads/main");
  await gh("/git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${opts.branch}`, sha: main.object.sha }) });
  for (const f of opts.files) {
    // An existing file (a new version of the component) needs its sha.
    const old = await gh<{ sha?: string }>(`/contents/${f.path}?ref=${encodeURIComponent(opts.branch)}`).catch(() => null);
    await gh(`/contents/${f.path}`, { method: "PUT", body: JSON.stringify({ message: opts.title, content: Buffer.from(f.content, "utf8").toString("base64"), branch: opts.branch, ...(old?.sha && { sha: old.sha }) }) });
  }
  const pr = await gh<{ number: number; html_url: string; title: string; created_at: string }>("/pulls", { method: "POST", body: JSON.stringify({ title: opts.title, head: opts.branch, base: "main", body: opts.body, draft: false }) });
  return { number: pr.number, url: pr.html_url, title: pr.title, state: "open", branch: opts.branch, at: pr.created_at };
}

/** The pull requests on branches starting with this prefix, newest first. */
export async function pullRequestsFor(prefix: string): Promise<PullRequest[]> {
  if (!githubReady()) return [];
  const list = await gh<{ number: number; html_url: string; title: string; state: string; merged_at: string | null; created_at: string; head: { ref: string } }[]>("/pulls?state=all&per_page=100&sort=created&direction=desc");
  return list
    .filter((p) => p.head.ref.startsWith(prefix))
    .slice(0, 20)
    .map((p) => ({ number: p.number, url: p.html_url, title: p.title, state: p.merged_at ? "merged" : p.state === "open" ? "open" : "closed", branch: p.head.ref, at: p.created_at }));
}

/** The paths on main under these folders (the design-agent's map of the files it may read). */
export async function repoPaths(prefixes: string[]): Promise<string[]> {
  if (!githubReady()) return [];
  const tree = await gh<{ tree: { path: string; type: string }[] }>("/git/trees/main?recursive=1");
  return tree.tree.filter((t) => t.type === "blob" && prefixes.some((p) => t.path.startsWith(p))).map((t) => t.path);
}

/** One file's text as it is on main now. */
export async function repoFile(path: string): Promise<string> {
  if (!githubReady()) throw new Error("GitHub er ikke sat op.");
  if (!/^[A-Za-z0-9_./-]{1,200}$/.test(path) || path.includes("..")) throw new Error("Ugyldig sti.");
  const f = await gh<{ content?: string; encoding?: string }>(`/contents/${path}?ref=main`);
  if (f.encoding !== "base64" || typeof f.content !== "string") throw new Error(`${path} kunne ikke læses.`);
  return Buffer.from(f.content, "base64").toString("utf8");
}
