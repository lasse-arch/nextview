import type { SiteContent } from "./content";
import { blockName } from "./distinct";

/*
 * The engine's contract speaks zod (English, dotted paths). In the
 * Website-builder an issue should say where it is and what to do, in Danish:
 * "Forsiden, blok 4 (Ydelser), Overskrift: skal udfyldes".
 */

const FIELDS: Record<string, string> = {
  title: "Overskrift",
  eyebrow: "Lille linje over overskriften",
  text: "Tekst",
  intro: "Indledning",
  body: "Tekst",
  label: "Knaptekst",
  href: "Link",
  src: "Billede",
  alt: "Billedbeskrivelse",
  caption: "Billedtekst",
  description: "Beskrivelse",
  slug: "Adresse",
  email: "E-mail",
  phone: "Telefon",
  name: "Navn",
  items: "Punkter",
  blocks: "Blokke",
  variant: "Udgave",
  type: "Bloktype",
  cta: "Knap",
  ctas: "Knapper",
  image: "Billede",
  logo: "Logo",
  address: "Adresse",
  domain: "Domæne",
  nav: "Menupunkt",
  question: "Spørgsmål",
  answer: "Svar",
  price: "Pris",
  value: "Tal",
  role: "Rolle",
  icon: "Ikon",
  colors: "Farver",
  fonts: "Skrifttyper",
  theme: "Design",
  business: "Virksomheden",
  header: "Toppen",
  footer: "Bunden",
  columns: "Kolonner",
  links: "Links",
  pages: "Sider",
};

const field = (k: string) => FIELDS[k] ?? k;

/** "pages.0.blocks.3.title" → "Forsiden, blok 4 (Ydelser), Overskrift". */
export function issueWhere(path: string, content: unknown): string {
  if (!path) return "Hele siden";
  const keys = path.split(".");
  const site = content as Partial<SiteContent> | null;
  const out: string[] = [];
  let i = 0;
  if (keys[0] === "pages" && /^\d+$/.test(keys[1] ?? "")) {
    const page = site?.pages?.[Number(keys[1])];
    // By its address - short and unique: "Forsiden", "/om-os".
    const slug = typeof page?.slug === "string" ? page.slug : null;
    out.push(slug === "" ? "Forsiden" : slug && slug.length <= 40 ? `/${slug}` : `Side ${Number(keys[1]) + 1}`);
    i = 2;
    if (keys[2] === "blocks" && /^\d+$/.test(keys[3] ?? "")) {
      const n = Number(keys[3]);
      const type = (page?.blocks?.[n] as { type?: string } | undefined)?.type;
      out.push(`blok ${n + 1}${type ? ` (${blockName(type)})` : ""}`);
      i = 4;
    }
  }
  for (; i < keys.length; i++) {
    const k = keys[i];
    if (/^\d+$/.test(k)) out[out.length - 1] = `${out[out.length - 1] ?? "punkt"} nr. ${Number(k) + 1}`;
    else out.push(field(k));
  }
  return out.join(", ");
}

/** zod's message in Danish - what is wrong, said as what to do. Unknown messages pass through. */
export function issueDanish(message: string): string {
  let m: RegExpExecArray | null;
  if (/received undefined/.test(message)) return "skal udfyldes";
  if ((m = /expected string to have >=(\d+) characters?/.exec(message))) return m[1] === "1" ? "skal udfyldes" : `skal være mindst ${m[1]} tegn`;
  if ((m = /expected string to have <=(\d+) characters?/.exec(message))) return `må højst være ${m[1]} tegn`;
  if ((m = /expected array to have >=(\d+) items?/.exec(message))) return m[1] === "1" ? "skal have mindst én" : `skal have mindst ${m[1]}`;
  if ((m = /expected array to have <=(\d+) items?/.exec(message))) return `må højst have ${m[1]}`;
  if ((m = /expected number to be >=(\S+)/.exec(message))) return `skal være mindst ${m[1]}`;
  if ((m = /expected number to be <=(\S+)/.exec(message))) return `må højst være ${m[1]}`;
  if ((m = /Invalid option: expected one of (.+)$/.exec(message))) return `skal være en af: ${m[1].replace(/"/g, "").split("|").join(", ")}`;
  if ((m = /Invalid discriminator value\. Expected (.+)$/.exec(message))) return `ukendt bloktype (kan være: ${m[1].replace(/'/g, "").split(" | ").map(blockName).join(", ")})`;
  if (/Invalid email/.test(message)) return "er ikke en gyldig e-mailadresse";
  if (/Invalid URL/.test(message)) return "er ikke en gyldig adresse";
  if (/must match pattern \/\^\(\[a-z0-9-\]/.test(message)) return "må kun have små bogstaver, tal og bindestreg (fx om-os)";
  if (/must match pattern/.test(message)) return "har ikke den rigtige form";
  if ((m = /Unrecognized keys?: (.+)$/.exec(message))) return `kender ikke feltet ${m[1]}`;
  if ((m = /Invalid input: expected (\w+), received (\w+)/.exec(message))) return `forkert slags indhold (skal være ${({ string: "tekst", number: "et tal", array: "en liste", object: "en gruppe felter", boolean: "ja/nej" })[m[1]] ?? m[1]})`;
  return message;
}

/** The engine's issues, readable in the Website-builder. */
export const danishIssues = (issues: { path: string; message: string }[], content: unknown) => issues.map((i) => ({ path: issueWhere(i.path, content), message: issueDanish(i.message) }));
