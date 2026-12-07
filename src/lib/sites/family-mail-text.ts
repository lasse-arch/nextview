/*
 * The mails to the families (Ønsk et besøg) - the pure part, shared by the
 * customer's page where the school words them itself (/kunde, "Mails"), the
 * Website-builder and the sending (family-mail.ts). The standard texts were
 * approved by Lasse 2026-12-07; a school's own wording replaces them.
 */

export const FAMILY_MAILS = ["bekraeft", "paamind", "tak"] as const;
export type FamilyMailKey = (typeof FAMILY_MAILS)[number];
export const isFamilyMail = (v: unknown): v is FamilyMailKey => typeof v === "string" && (FAMILY_MAILS as readonly string[]).includes(v);

export const FAMILY_MAIL_NAMES: Record<FamilyMailKey, { name: string; when: string }> = {
  bekraeft: { name: "Bekræftelse af besøg", when: "Sendes, når I bekræfter en tid på en henvendelse." },
  paamind: { name: "Påmindelse dagen før", when: "Sendes dagen før besøget, om eftermiddagen." },
  tak: { name: "Tak for besøget", when: "Sendes dagen efter besøget, om formiddagen." },
};

export type MailText = { subject: string; body: string };

export const STANDARD_TEXTS: Record<FamilyMailKey, MailText> = {
  bekraeft: {
    subject: "Bekræftelse af jeres besøg {dato} kl. {tid}",
    body: "Kære {navn}\n\nTak for jeres interesse for {skole}. Vi bekræfter hermed jeres besøg {dato} kl. {tid}.\n\n{vært} tager imod jer på {adresse}.\n\nHar I brug for at ændre tidspunktet, er I velkomne til at svare på denne mail eller ringe til os på {telefon}.\n\nVi glæder os til at møde jer.\n\nMed venlig hilsen\n{skole}",
  },
  paamind: {
    subject: "Vi ser frem til jeres besøg i morgen",
    body: "Kære {navn}\n\nVi glæder os til at se jer i morgen kl. {tid}. Her er lidt praktisk information før besøget:\n\nParkering: {parkering}\nI bliver taget imod af: {vært}\nProgrammet: {program}\n\nDer vil være god tid til spørgsmål undervejs.\n\nAdresse: {adresse}\n\nMed venlig hilsen\n{skole}",
  },
  tak: {
    subject: "Tak for jeres besøg",
    body: "Kære {navn}\n\nTak fordi I besøgte os i går. Vi håber, I fik et godt indtryk af skolen.\n\nHvis I har lyst til at se skolen igen, kan I gå rundt i vores virtuelle tour her: {link}\n\nI er altid velkomne til at kontakte os, hvis I har spørgsmål eller ønsker at gå videre med en indskrivning.\n\nMed venlig hilsen\n{skole}",
  },
};

/** The words that can be put in a text, with what each becomes. */
export const PLACEHOLDERS: [string, string][] = [
  ["navn", "Familiens navn, som de skrev det"],
  ["skole", "Skolens navn"],
  ["dato", "Dagen for besøget, fx tirsdag den 12. januar"],
  ["tid", "Klokkeslæt, fx 10.00"],
  ["vært", "Den, der tager imod"],
  ["adresse", "Skolens adresse"],
  ["telefon", "Skolens telefon"],
  ["parkering", "Hvor man parkerer"],
  ["program", "Hvad der skal ske"],
  ["link", "Linket til den virtuelle tour"],
];

export type VisitSettings = { host: string; parking: string; program: string; address: string; phone: string; replyTo: string; tourUrl: string };
export const EMPTY_SETTINGS: VisitSettings = { host: "", parking: "", program: "", address: "", phone: "", replyTo: "", tourUrl: "" };

const cut = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "");
export function settingsOf(v: unknown): VisitSettings {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  return { host: cut(o.host, 120), parking: cut(o.parking, 400), program: cut(o.program, 800), address: cut(o.address, 200), phone: cut(o.phone, 40), replyTo: cut(o.replyTo, 200), tourUrl: cut(o.tourUrl, 300) };
}

export function textsOf(v: unknown): Partial<Record<FamilyMailKey, MailText>> {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Partial<Record<FamilyMailKey, MailText>> = {};
  for (const k of FAMILY_MAILS) {
    const t = o[k] as { subject?: unknown; body?: unknown } | undefined;
    const subject = cut(t?.subject, 200).replace(/\n/g, " ");
    const body = cut(t?.body, 5000);
    if (subject && body) out[k] = { subject, body };
  }
  return out;
}

/**
 * Fills a text in: {words} become their values. A line whose words are all empty is left out (no "Parkering: "
 * with nothing after it), and an unknown {word} stays as written.
 */
export function fillText(text: string, values: Record<string, string>): string {
  const lines = text.split("\n").flatMap((line) => {
    const words = [...line.matchAll(/\{([a-zæøå]+)\}/g)].map((m) => m[1]).filter((w) => w in values);
    if (words.length && words.every((w) => !values[w])) return [];
    return [line.replace(/\{([a-zæøå]+)\}/g, (all, w: string) => (w in values ? values[w] : all))];
  });
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Put under every mail that has the family's own tour link (lib/sites/tour-link.ts), whatever the school wrote.
 * Approved by Lasse 2026-12-07.
 */
export const TOUR_LINK_NOTICE = "Når du åbner linket til den virtuelle rundvisning i en mail fra os, kan vi se, at du har åbnet den, så vi kan følge op på dit besøg.";

/** Under a mail with the family's own tour link, when the school's site has its privacy policy (approved 2026-12-07). */
export const policyLine = (url: string) => `Læs, hvordan vi bruger jeres oplysninger, i vores privatlivspolitik: ${url}`;
