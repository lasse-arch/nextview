"use server";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { claudeCostUsd } from "@/lib/claude-cost";
import { guardSiteAdmin } from "@/lib/sites/access";
import { strategyOf, actionText } from "@/lib/sites/strategy";
import { distinctCheck, findingKey, RED_PHRASES, WEAK_PHRASES } from "@/lib/sites/distinct";
import { headingOf, openLandings, seoCheck } from "@/lib/sites/seo";
import { altGaps } from "@/lib/sites/alt-gaps";
import type { Strategy } from "@/lib/sites/strategy";
import { checkPruned } from "@/lib/sites/preview";
import { memoryFor } from "@/lib/sites/ai-memory";
import type { SiteContent } from "@/lib/sites/content";
import { buildLanding } from "@/lib/actions/site-ads";
import { toursContext } from "@/lib/sites/tour-lookup";

/** A request for a new landing page ("lav en landingsside om ...", "byg en landing page til ..."). */
const LANDING_ASK = /\b(lav|byg|opret|ny|nyt|lave|bygge|make|create)\b[^.?!]{0,60}\blandings?\s?-?(page|pages|side|siden|sider|sides)\b|\blandings?\s?-?(page|side)\b[^.?!]{0,40}\b(til|om|for)\b/i;

/*
 * nextviewAI as a chat in the Website-builder, like the tour editor's: the team
 * writes what they want ("gør knapperne runde", "skriv forsiden kortere", "lav en
 * side om priser"), nextviewAI answers with exact changes to the site's content
 * (the engine's schema, site-engine/src/schema.ts) and a short reply. The changes
 * must pass the engine's contract and carry no red phrase, or nextviewAI gets
 * one more go. Nothing is saved or published here: the editor puts the result in
 * the draft, where it can be undone.
 */

export type SiteChatTurn = { role: "user" | "assistant"; text: string };
/**
 * Something the team attached in the chat, already uploaded and made fit for phones in the browser: a picture
 * (/site/..., made a WebP no wider than 2400 px on upload) with a small JPEG preview nextviewAI can see, or a film
 * in two sizes (a light one that plays by itself and an HD one, on Vercel Blob).
 */
export type SiteChatAttachment = { kind: "billede"; src: string; name: string; width: number; height: number; preview?: string } | { kind: "film"; src: string; hd?: string; name: string };

const PICTURE = /^\/site\/[A-Za-z0-9._\/-]{1,200}$/;
const FILM = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/[A-Za-z0-9._\/-]{1,300}\.mp4$/;
const PREVIEW = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{100,600000}$/;

/** Only what we made ourselves gets through: our own picture addresses, our own film storage, a small JPEG. */
function cleanAttachments(list: unknown): SiteChatAttachment[] {
  if (!Array.isArray(list)) return [];
  const out: SiteChatAttachment[] = [];
  for (const a of list.slice(0, 6)) {
    if (!a || typeof a !== "object") continue;
    const x = a as Record<string, unknown>;
    const name = typeof x.name === "string" ? x.name.replace(/[<>\n\r]/g, "").slice(0, 120) : "";
    if (x.kind === "billede" && typeof x.src === "string" && PICTURE.test(x.src))
      out.push({ kind: "billede", src: x.src, name, width: Math.max(0, Math.min(10000, Number(x.width) || 0)), height: Math.max(0, Math.min(10000, Number(x.height) || 0)), preview: typeof x.preview === "string" && PREVIEW.test(x.preview) ? x.preview : undefined });
    else if (x.kind === "film" && typeof x.src === "string" && FILM.test(x.src)) out.push({ kind: "film", src: x.src, hd: typeof x.hd === "string" && FILM.test(x.hd) ? x.hd : undefined, name });
  }
  return out;
}
export type SiteChatResult =
  | { ok: true; reply: string; content: string; changed: number; askRemember: { shared: boolean; text: string }[]; designAsk?: string }
  | { ok: false; error: string };

const Out = z.object({
  reply: z.string().describe("Kort svar på dansk: hvad du har ændret, eller ét opklarende spørgsmål."),
  changes: z
    .array(
      z.object({
        op: z.enum(["set", "delete"]),
        path: z.string().describe('Sti i indholdet med / imellem, fx "business/about", "pages/0/blocks/2/title" eller "pages/0/blocks/-" (- = tilføj sidst i en liste).'),
        value_json: z.string().describe('Den nye værdi som JSON (fx "\\"Ring til os\\"" eller "{...}"). Tom ved delete.'),
      })
    )
    .describe("Ændringerne. Tom liste, hvis du kun svarer eller spørger."),
  ask_remember: z
    .array(z.object({ shared: z.boolean().describe("true = gælder alle Nextview360's sider, false = kun denne kunde"), text: z.string() }))
    .describe("Noter, du foreslår at huske, når teamet retter dig eller siger, hvordan de vil have det. Teamet bliver spurgt først. Højst 2, ofte tom."),
  design_request: z
    .string()
    .describe("Kun når (en del af) ønsket kræver en ændring i designets kode, som indhold og look ikke kan: hele ønsket skrevet klart og konkret til design-agenten (hvad, hvor på siden, mobil/computer). Ellers tom."),
});

/** What nextviewAI never changes here: the site's id and address, the skin, where forms are sent (endpoints) and the tracking ids (pixels are set by hand under Google og måling). */
const LOCKED = new Set(["id", "domain", "skin", "tags", "endpoints"]);

/** Applies one change to the copy in progress. Paths are "/"-separated keys and list indexes. */
function apply(root: Record<string, unknown>, op: "set" | "delete", pathText: string, value: unknown) {
  const keys = pathText.split("/").filter(Boolean);
  if (!keys.length) throw new Error("Tom sti");
  if (LOCKED.has(keys[0])) throw new Error(`"${keys[0]}" ændres ikke her`);
  if (keys.some((k) => k === "__proto__" || k === "constructor" || k === "prototype")) throw new Error("Ugyldig sti");
  let node: unknown = root;
  for (const k of keys.slice(0, -1)) {
    const at = node as Record<string, unknown>;
    if (at[k] == null) at[k] = {};
    node = at[k];
    if (typeof node !== "object") throw new Error(`"${pathText}" findes ikke`);
  }
  const last = keys[keys.length - 1];
  if (Array.isArray(node)) {
    const i = last === "-" ? node.length : Number(last);
    if (!Number.isInteger(i) || i < 0 || i > node.length) throw new Error(`"${pathText}" findes ikke`);
    if (op === "delete") node.splice(i, 1);
    else node[i] = value;
  } else if (op === "delete") delete (node as Record<string, unknown>)[last];
  else (node as Record<string, unknown>)[last] = value;
}

let schemaText: Promise<string> | null = null;
/** The engine's schema with its comments: what every field and block does. */
const engineSchema = () => (schemaText ??= readFile(path.join(process.cwd(), "site-engine/src/schema.ts"), "utf8").catch(() => ""));

async function system(): Promise<string> {
  return `Du er nextviewAI i Nextview360's Website-builder i Arpo. Teamet skriver på dansk, hvad de vil have ændret på en kundes hjemmeside: tekster, sider, blokke, design (farver, skrift, former), menu, SEO-tekster. Du svarer med de præcise ændringer til sidens indhold (changes) og et kort, venligt svar (reply) - som en dygtig webdesigner, der lige har lavet ændringen. Ingen teknisk snak om JSON eller stier i svaret.

Indholdet følger motorens skema herunder. Kommentarerne i skemaet siger, hvad hvert felt og hver blok gør - brug de blokke og felter, der findes, og opfind aldrig nye.

Vær selvsikker og hold dig til fakta:
- Før du ændrer eller foreslår noget, så se efter i <indhold> og <status>, hvordan det er nu. Er det allerede sådan, så sig det kort og klart ("Det er allerede på plads: ...") og lav ingen ændring. Lav aldrig en ændring igen, som allerede står i indholdet, og foreslå aldrig noget, du selv har lavet tidligere i samtalen.
- <status> er Arpos egne tjek af siden lige nu (overskrifter, billeder uden beskrivelse, SEO-fejl, advarsler, kampagnesider). Det er fakta. Modsig dem ikke, og find ikke på fejl, der ikke står der eller tydeligt kan ses i indholdet.
- Sig kun noget om siden, du kan se i <indhold>, <status> eller skemaet. Gæt ikke ("sandsynligvis", "måske", "det kunne være"). Ved du det ikke, så sig præcist, hvad du ikke kan se, og hvad du skal bruge.
- Svar som en, der har styr på det: kort, konkret, uden undskyldninger og uden at gentage dig selv.
- <tours> er alle tours i Arpo, som de er sat op nu. Taler teamet om en tour, en case eller en kunde med tour, står dens menu, steder, rundvisninger, knapper (fx booking), funktioner, sprog og adresse der. Skriv kun det om en tour, der står i <tours>: opfind aldrig, hvad en tour kan, og brug kun et tour-link, der står der. Er touren ikke udgivet eller ikke lavet endnu, eller mangler fx hvor stedet ligger, så sig det præcist. Billeder fra en tour kan ikke sættes direkte ind på hjemmesiden - bed teamet lægge dem ind.
- Kun når noget virkelig ikke kan løses i indholdet eller med look, er det design_request. Siger <status>, at noget er i orden (fx at en side har en hovedoverskrift), så er der intet at sende videre.

Regler:
- Ændr kun det, der bliver bedt om. Bevar alt andet.
- Find ALDRIG på fakta: tal, navne, citater, anmeldelser, priser, årstal, kunder. Mangler noget, så spørg i reply eller skriv uden det.
- Skriv som kunden selv taler (strategiens stemme), kort, konkret og varmt - ingen reklamesprog. Sig noget, kun denne kunde kan sige.
- Undgå disse floskler helt: ${RED_PHRASES.join(", ")}. Og disse svage ord: ${WEAK_PHRASES.join(", ")}.
- Overskrifter korte. *ord* i stjerner bliver fremhævet - højst én gang pr. overskrift.
- Billeder: brug kun adresser, der allerede står i indholdet, eller dem i <vedhæftet>. Du kan se de vedhæftede billeder - skriv en alt-tekst, der siger, hvad billedet viser. Brug billedet der, hvor det giver mening, eller hvor teamet beder om det.
- Film: brug kun dem i <vedhæftet>. En hero-film: video = den lette udgave, videoHd = HD-udgaven. En video-blok: url = HD-udgaven. Opfind aldrig adresser.
- id, domain, skin, endpoints og tags (måling og pixels) ændrer du ikke.
- Hver blok har look (Udseende i Arpo): luft over og under (space), kun mobil eller kun computer (show), overskriftens størrelse (heading) og afspilknappens placering på en hero-film (button). Brug det, når teamet beder om at flytte, gøre større/mindre, skjule på mobil eller give mere/mindre luft - fx "flyt playknappen højere op" = look.button "middle" (eller "high"). Sig i reply, hvad du har valgt.
- Resten af designet (farver, skrift, former, tegninger og faste dele i et skin som nextview360, eller motorens blokke) ligger i koden. Sig aldrig "det kan jeg ikke": kan ønsket ikke klares i indholdet eller med look, så skriv det i design_request. Så laver design-agenten et forslag til koden, som teamet ser og godkender, før det kommer på siden. Sig i reply, at du har gjort det klar, og at de trykker "Lav et designforslag".
- Alt skal virke på mobil.
- Er ønsket uklart, så stil ét kort spørgsmål i reply og lad changes være tom.
- Ændringerne lander i kladden. Intet bliver udgivet, før teamet trykker Udgiv - så sig aldrig, at noget er live.

Hukommelse: følg det, der står i <hukommelse>. Retter teamet dig, eller siger de, hvordan kunden eller Nextview360 vil have det, så foreslå det som én kort sætning i ask_remember.

<skema>
${await engineSchema()}
</skema>`;
}

/** Arpo's own checks of the site as it is now, given to nextviewAI as facts so it doesn't redo or contradict them. */
function statusOf(c: SiteContent, s: Strategy): string {
  const fine = new Set(s.fine ?? []);
  const named = (slug: string) => (slug ? `/${slug}` : "forsiden");
  const landings = new Set(openLandings(c, s).map((p) => p.slug));
  const pages = (c.pages ?? []).map((p) => {
    const h1 = headingOf(p);
    const noAlt = altGaps(c, p.slug).length;
    return `- ${named(p.slug)}: ${p.noindex ? "skjult for Google" : landings.has(p.slug) ? "kampagneside, der skal skjules for Google" : "vises i Google"}${p.nav ? ", i menuen" : ""}; hovedoverskrift (H1): ${h1 ? `"${h1.slice(0, 90)}"` : "ingen i indholdet (motoren kan stadig have en)"}; billeder uden beskrivelse: ${noAlt}`;
  });
  const seo = seoCheck(c, s).map((f) => `- ${f.level === "red" ? "Skal rettes" : "Råd"}: ${f.text}`);
  const warn = distinctCheck(c, s)
    .filter((f) => f.rule.level === "red" || !fine.has(findingKey(f)))
    .map((f) => `- ${f.rule.level === "red" ? "Rødt" : "Advarsel"}: ${f.rule.title} (${f.detail})`);
  return [
    "Sider:",
    ...pages,
    `SEO-tjekket lige nu: ${seo.length ? "" : "ingen fejl"}`,
    ...seo.slice(0, 40),
    `Særpræg og regler lige nu: ${warn.length ? "" : "ingen punkter"}`,
    ...warn.slice(0, 40),
    ...(fine.size ? [`Advarsler, teamet har godkendt som de er (tag dem ikke op igen): ${fine.size}`] : []),
  ].join("\n");
}

const line = (title: string, v: string | string[] | undefined) => {
  const t = Array.isArray(v) ? v.filter(Boolean).join("; ") : (v ?? "").trim();
  return t ? `${title}: ${t}` : "";
};

export async function siteChat(siteId: string, input: { content: string; history: SiteChatTurn[]; request: string; attachments?: SiteChatAttachment[] }): Promise<SiteChatResult> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  const key = process.env.ANTHROPIC_API_KEY || null;
  if (!key) return { ok: false, error: "nextviewAI er ikke sat op (mangler nøgle)." };
  const request = (typeof input?.request === "string" ? input.request.trim().slice(0, 4000) : "") || (Array.isArray(input?.attachments) && input.attachments.length ? "Brug det vedhæftede, hvor det passer bedst." : "");
  if (!request) return { ok: false, error: "Skriv, hvad nextviewAI skal gøre." };
  if (typeof input.content !== "string" || input.content.length > 2_000_000) return { ok: false, error: "Indholdet er for stort." };
  let content: SiteContent;
  try {
    content = JSON.parse(input.content) as SiteContent;
  } catch {
    return { ok: false, error: "Indholdet kunne ikke læses." };
  }
  const site = await prisma.site.findUnique({ where: { id: String(siteId) }, select: { slug: true, strategy: true } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  // "Lav en landingsside ...": built by the landing page builder (the one Annoncer uses), never as an ordinary page
  // with menu and questions - one way to make a landing page, so they all get the approved layout and the proof.
  if (LANDING_ASK.test(request) && !(input.history ?? []).length) {
    const typed = request.match(/(?:^|\s)\/([a-z0-9æøå-]{3,60})(?=\s|$|[.,!?])/i)?.[1] ?? "";
    const r = await buildLanding(String(siteId), { campaign: { name: request.replace(/\s+/g, " ").slice(0, 80), channel: "meta", audience: "", headlines: [], texts: [request.slice(0, 600)] }, slug: typed, kind: /quiz/i.test(request) ? "quiz" : /beregner|elevstøtte/i.test(request) ? "beregner" : "side" });
    if (!r.ok) return { ok: false, error: r.error };
    if (content.pages.some((p) => p.slug === r.page.slug)) return { ok: false, error: `Der findes allerede en side på /${r.page.slug} i kladden. Skriv en anden adresse, fx "/${r.page.slug}-2".` };
    content.pages.push(r.page);
    const todo = r.check.length ? `\n\nTjek inden den bruges:\n${r.check.map((x) => `- ${x}`).join("\n")}` : "";
    return { ok: true, reply: `Landingssiden ligger i kladden på /${r.page.slug}: uden menu, med "Bliv ringet op" i toppen, tryghed og beviser fra jeres egne sider og formularen til sidst. Den er lukket for Google. Knyt den til en kampagne under Annoncer, så henvendelserne tælles.${todo}`, content: JSON.stringify(content), changed: 1, askRemember: [] };
  }
  const s = strategyOf(site.strategy);
  const action = actionText(s);
  const talk = [request, ...(Array.isArray(input.history) ? input.history.slice(-12).map((t) => (typeof t?.text === "string" ? t.text.slice(0, 4000) : "")) : [])].join("\n");
  const [memory, saved, tours] = await Promise.all([
    memoryFor(String(siteId)).catch(() => ""),
    prisma.siteVersion.findMany({ where: { siteId: String(siteId) }, orderBy: { number: "desc" }, take: 8, select: { number: true, note: true } }).catch(() => []),
    toursContext(talk).catch(() => ""),
  ]);
  const history = (Array.isArray(input.history) ? input.history : [])
    .filter((t) => (t?.role === "user" || t?.role === "assistant") && typeof t.text === "string" && t.text.trim())
    .slice(-12)
    .map((t) => ({ role: t.role, content: t.text.slice(0, 4000) }));
  // The conversation must start with the team and alternate.
  while (history.length && history[0].role !== "user") history.shift();
  const turns: { role: "user" | "assistant"; content: string }[] = [];
  for (const t of history) {
    if (turns.length && turns[turns.length - 1].role === t.role) turns[turns.length - 1].content += `\n\n${t.content}`;
    else turns.push({ ...t });
  }
  if (turns.length && turns[turns.length - 1].role === "user") turns.pop();

  // The big part that stays the same from call to call (the site's content, its strategy and memory) goes in the
  // system prompt and is cached, before the conversation - so the next question, a second try or the next
  // "Ret med nextviewAI" on the same draft reads it at a tenth of the price. What changes often comes after.
  const stable = [
    ...(memory ? [memory] : []),
    `<strategi>\n${[line("Mål", s.goal), line("Målgruppe", s.audience), line("Hovedhandling", action ? `${action}${s.mainActionNote ? ` (${s.mainActionNote})` : ""}` : ""), line("Det særlige", s.special), line("Bevis", s.proof), line("Stemme", s.voice), line("Undgå", s.avoid), line("Søgeord", s.keywords)].filter(Boolean).join("\n") || "(ikke udfyldt)"}\n</strategi>`,
    `<indhold>\n${JSON.stringify(content)}\n</indhold>`,
  ].join("\n\n");
  const context = [
    `<status>\n${statusOf(content, s)}${saved.length ? `\nSenest gemte versioner: ${saved.map((v) => `v${v.number}${v.note ? ` "${v.note.slice(0, 140)}"` : ""}`).join("; ")}` : ""}\n</status>`,
    ...(tours ? [tours] : []),
  ].join("\n\n");

  const attached = cleanAttachments(input.attachments);
  const attachedText = attached.length
    ? `\n\n<vedhæftet>\n${attached.map((a, i) => (a.kind === "billede" ? `Billede ${i + 1}: ${a.src} (${a.width}x${a.height}, "${a.name}")` : `Film ${i + 1}: let udgave ${a.src}${a.hd ? `, HD-udgave ${a.hd}` : ""} ("${a.name}")`)).join("\n")}\n</vedhæftet>`
    : "";
  const pictures = attached.flatMap((a, i) => (a.kind === "billede" && a.preview ? [{ type: "text" as const, text: `Billede ${i + 1}:` }, { type: "image" as const, source: { type: "base64" as const, media_type: "image/jpeg" as const, data: a.preview.slice("data:image/jpeg;base64,".length) } }] : []));

  const client = new Anthropic({ apiKey: key });
  const sys = await system();
  let feedback = "";
  for (let round = 0; round < 2; round++) {
    let r;
    try {
      // Streamed: a long answer (up to 32k tokens) must be, and finalMessage() still gives the parsed result.
      r = await client.messages.stream({
        model: "claude-opus-5-5",
        max_tokens: 32000,
        system: [
          { type: "text", text: sys, cache_control: { type: "ephemeral" } },
          { type: "text", text: stable, cache_control: { type: "ephemeral" } },
        ],
        messages: [...turns, { role: "user", content: [...pictures, { type: "text", text: `${context}${attachedText}\n\n<ønske>${request}</ønske>${feedback}` }] }],
        thinking: { type: "adaptive" },
        output_config: { effort: "medium", format: zodOutputFormat(Out) },
      }, { signal: AbortSignal.timeout(280_000) }).finalMessage();
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: "nextviewAI-nøglen virker ikke længere." };
      return { ok: false, error: `Kunne ikke få fat i nextviewAI (${err instanceof Error ? err.message : err}).` };
    }
    const u = r.usage;
    await prisma.tourAiUsage
      .create({ data: { tourSlug: `site:${site.slug}`, userName: user.name, kind: "hjemmeside-chat", inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0, costUsd: claudeCostUsd(u) } })
      .catch(() => {});
    if (r.stop_reason === "refusal") return { ok: false, error: "nextviewAI ville ikke lave den ændring." };
    if (r.stop_reason === "max_tokens") return { ok: false, error: "Ændringen blev for stor. Del den op i mindre bidder." };
    const out = r.parsed_output;
    if (!out) return { ok: false, error: "nextviewAI svarede ikke som ventet. Prøv igen." };
    const askRemember = out.ask_remember.filter((n) => n.text.trim()).slice(0, 2).map((n) => ({ shared: Boolean(n.shared), text: n.text.trim().slice(0, 300) }));
    const designAsk = out.design_request.trim().slice(0, 3000) || undefined;
    if (!out.changes.length) return { ok: true, reply: out.reply, content: input.content, changed: 0, askRemember, designAsk };
    let unchanged = false;

    const next = structuredClone(content) as unknown as Record<string, unknown>;
    let problem = "";
    try {
      for (const c of out.changes) apply(next, c.op, c.path, c.op === "set" ? JSON.parse(c.value_json) : undefined);
    } catch (err) {
      problem = err instanceof Error ? err.message : String(err);
    }
    if (!problem && JSON.stringify(next) === JSON.stringify(content)) {
      // Everything it "changed" was already so: say that, once, instead of claiming a change.
      if (round === 0) {
        unchanged = true;
        problem = "ændringerne ændrede intet, for det står allerede sådan i indholdet";
      } else return { ok: true, reply: out.reply, content: input.content, changed: 0, askRemember, designAsk };
    }
    if (!problem) {
      const before = JSON.stringify(content).toLowerCase();
      const after = JSON.stringify(next).toLowerCase();
      // Only a red phrase it brought in - one already on the site is Særpræg's to point out.
      const red = RED_PHRASES.filter((ph) => after.includes(ph.toLowerCase()) && !before.includes(ph.toLowerCase()));
      const checked = await checkPruned(next);
      if (red.length) problem = `teksten indeholdt ${red.map((p) => `"${p}"`).join(", ")}`;
      else if (!checked.ok) problem = checked.issues.slice(0, 6).map((i) => `${i.path}: ${i.message}`).join("; ");
      else return { ok: true, reply: out.reply, content: JSON.stringify(next), changed: out.changes.length, askRemember, designAsk };
    }
    feedback = unchanged
      ? `\n\n(Dit forrige forsøg ændrede intet: ${problem}. Lav ingen ændring. Sig kort og klart i reply, hvad der allerede er på plads, og om der er noget andet, der faktisk mangler.)`
      : `\n\n(Dit forrige forsøg kunne ikke bruges: ${problem}. Lav ændringen igen, så den holder skemaet og reglerne.)`;
  }
  return { ok: false, error: "nextviewAI's ændring holdt ikke motorens regler. Prøv at skrive det anderledes eller i mindre bidder." };
}
