import "server-only";
import { hash as blake3 } from "blake3-wasm";

/*
 * Cloudflare Pages "direct upload" for the websites on the engine
 * (lib/sites/publish.ts): one Pages project per site, every publication a
 * full deployment of plain files. Files are known by Cloudflare's hash of
 * their content, so each is only uploaded once. Same calls and the same token
 * as the tours (lib/tour-publish.ts): CLOUDFLARE_API_TOKEN (Cloudflare Pages:
 * Edit, nothing else) and CLOUDFLARE_ACCOUNT_ID, both only in Vercel. The
 * token never leaves the server, and Cloudflare's errors are passed on
 * without the request.
 */

const API = "https://api.cloudflare.com/client/v4";

export function pagesReady(): boolean {
  return Boolean(process.env.CLOUDFLARE_API_TOKEN && /^[0-9a-f]{32}$/.test(process.env.CLOUDFLARE_ACCOUNT_ID ?? ""));
}

async function cf<T>(path: string, init: RequestInit = {}, bearer = process.env.CLOUDFLARE_API_TOKEN): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${bearer}`, ...(init.headers ?? {}) }, cache: "no-store", signal: AbortSignal.timeout(120_000) });
  const body = (await res.json().catch(() => null)) as { success?: boolean; result?: T; errors?: { message?: string }[] } | null;
  if (!res.ok || !body?.success) throw new Error(`Cloudflare svarede ${res.status}: ${body?.errors?.map((e) => e.message).join("; ") || "ukendt fejl"}`);
  return body.result as T;
}

const account = () => `/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}`;
const json = (data: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

/** Cloudflare's name for a file: the hash of its content (as base64) and its extension. */
export const pagesHash = (data: Buffer, ext: string) => blake3(data.toString("base64") + ext).toString("hex").slice(0, 32);

/** A Pages project name: lowercase letters, digits and hyphens, at most 58 characters. */
const validProject = (name: string) => /^[a-z0-9][a-z0-9-]{0,56}[a-z0-9]$/.test(name);

/** Makes the project if it isn't there. Returns its own address (<name>.pages.dev or what Cloudflare gave it). */
export async function ensurePagesProject(name: string): Promise<string> {
  if (!validProject(name)) throw new Error(`Ugyldigt projektnavn: ${name}`);
  try {
    const p = await cf<{ subdomain?: string }>(`${account()}/pages/projects/${name}`);
    return `https://${p.subdomain ?? `${name}.pages.dev`}`;
  } catch (err) {
    if (!String(err).includes("404")) throw err;
    const p = await cf<{ subdomain?: string }>(`${account()}/pages/projects`, json({ name, production_branch: "main" }));
    return `https://${p.subdomain ?? `${name}.pages.dev`}`;
  }
}

export type PagesFile = { path: string; body: Buffer; type: string };

/**
 * Puts these files out as the project's new production deployment (or a
 * preview one on another branch). `headers` and `redirects` are Pages'
 * _headers and _redirects files. Returns the deployment's own address.
 */
export async function deployPages(project: string, files: PagesFile[], opts: { headers?: string; redirects?: string; branch?: string } = {}): Promise<string | null> {
  if (!pagesReady()) throw new Error("Cloudflare er ikke sat op - CLOUDFLARE_API_TOKEN og CLOUDFLARE_ACCOUNT_ID mangler i Vercel.");
  if (!validProject(project)) throw new Error(`Ugyldigt projektnavn: ${project}`);
  const byPath = new Map<string, { hash: string; file: PagesFile }>();
  for (const f of files) {
    if (!f.path.startsWith("/") || f.path.includes("..")) throw new Error(`Ugyldig sti: ${f.path}`);
    byPath.set(f.path, { hash: pagesHash(f.body, (f.path.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase()), file: f });
  }
  const { jwt } = await cf<{ jwt: string }>(`${account()}/pages/projects/${project}/upload-token`);
  const hashes = [...new Set([...byPath.values()].map((v) => v.hash))];
  const missing = new Set(hashes.length ? await cf<string[]>("/pages/assets/check-missing", json({ hashes }), jwt) : []);
  const byHash = new Map([...byPath.values()].map((v) => [v.hash, v.file]));

  // Up in batches of at most ~20 MB.
  let batch: { key: string; value: string; metadata: { contentType: string }; base64: true }[] = [];
  let size = 0;
  const send = async () => {
    if (!batch.length) return;
    await cf("/pages/assets/upload", json(batch), jwt);
    batch = [];
    size = 0;
  };
  for (const h of missing) {
    const f = byHash.get(h);
    if (!f) continue;
    if (size + f.body.length > 20 * 1024 * 1024) await send();
    batch.push({ key: h, value: f.body.toString("base64"), metadata: { contentType: f.type }, base64: true });
    size += f.body.length;
  }
  await send();
  if (hashes.length) await cf("/pages/assets/upsert-hashes", json({ hashes }), jwt).catch(() => {});

  const form = new FormData();
  form.set("manifest", JSON.stringify(Object.fromEntries([...byPath].map(([p, v]) => [p, v.hash]))));
  form.set("branch", opts.branch ?? "main");
  if (opts.headers) form.set("_headers", new File([opts.headers], "_headers"));
  if (opts.redirects) form.set("_redirects", new File([opts.redirects], "_redirects"));
  const made = await cf<{ url?: string }>(`${account()}/pages/projects/${project}/deployments`, { method: "POST", body: form });
  return made?.url ?? null;
}
