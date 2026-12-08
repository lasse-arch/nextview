import "server-only";
import { readLimited, safeFetch } from "@/lib/safe-fetch";
import { fromXml, toXml } from "@/lib/deepl-xml";

/*
 * DeepL (deepl.com): translation software, used by the Website-builder's Sprog panel as the alternative to
 * nextviewAI. The key lives only in Vercel (DEEPL_API_KEY) and goes in the Authorization header - never in a URL,
 * a log or an error message. A free key (ending in ":fx") uses DeepL's free address.
 *
 * The site's texts have a little formatting (**fed**, *kursiv*, [links](adresse), line breaks and {placeholders}),
 * which DeepL would otherwise translate or lose: it goes over as XML tags DeepL keeps, and comes back as it was.
 */

export class DeepLError extends Error {}

export const deeplReady = () => Boolean(process.env.DEEPL_API_KEY);

const TARGET: Record<string, string> = { en: "EN-GB", de: "DE", sv: "SV", no: "NB", fr: "FR", es: "ES", it: "IT", nl: "NL", pl: "PL", fi: "FI" };

/** Danish texts into `lang`, in the same order. Throws DeepLError with a short Danish reason. */
export async function deeplTranslate(texts: string[], lang: string): Promise<string[]> {
  const key = process.env.DEEPL_API_KEY;
  if (!key) throw new DeepLError("DeepL er ikke sat op endnu (DEEPL_API_KEY i Vercel).");
  const target = TARGET[lang];
  if (!target) throw new DeepLError("DeepL kan ikke det sprog.");
  const api = key.endsWith(":fx") ? "https://api-free.deepl.com/v2/translate" : "https://api.deepl.com/v2/translate";
  const out: string[] = [];
  // At most 50 texts in one request (DeepL's limit), and well under its size limit.
  for (let at = 0; at < texts.length; at += 50) {
    const part = texts.slice(at, at + 50).map(toXml);
    let res: Response;
    try {
      res = await safeFetch(api, {
        method: "POST",
        headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: part.map((p) => p.xml), source_lang: "DA", target_lang: target, tag_handling: "xml", ignore_tags: ["x"], preserve_formatting: true }),
        signal: AbortSignal.timeout(60_000),
        maxRedirects: 0,
      });
    } catch {
      throw new DeepLError("DeepL svarede ikke.");
    }
    if (res.status === 403) throw new DeepLError("DeepL afviste nøglen (tjek DEEPL_API_KEY i Vercel).");
    if (res.status === 456) throw new DeepLError("DeepL-kontoens tegn for denne måned er brugt.");
    if (res.status === 429) throw new DeepLError("DeepL har for travlt lige nu. Prøv igen om lidt.");
    if (!res.ok) throw new DeepLError(`DeepL svarede ${res.status}.`);
    let body: { translations?: { text?: string }[] };
    try {
      body = JSON.parse((await readLimited(res, 5_000_000)).toString("utf8"));
    } catch {
      throw new DeepLError("DeepL svarede ikke som ventet.");
    }
    const got = body.translations ?? [];
    part.forEach((p, i) => out.push(typeof got[i]?.text === "string" ? fromXml(got[i].text!, p.links) : ""));
  }
  return out;
}
