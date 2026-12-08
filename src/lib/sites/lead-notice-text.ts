/*
 * The mail a customer's people get when a message comes in from their website (lib/sites/lead-notice.ts).
 * Shown to Lasse and approved before it goes out; it never holds the visitor's name or message - only that
 * something came in, and where to read it after logging in.
 */
export const LEAD_NOTICE_MINUTES = 15;

export function leadNoticeText(o: { domain: string; link: string; visit: boolean }) {
  return {
    subject: o.visit ? "Nogen vil gerne på besøg" : "Ny henvendelse fra jeres hjemmeside",
    body: [
      "Hej",
      o.visit ? `Der er kommet et ønske om et besøg gennem ${o.domain}.` : `Der er kommet en ny henvendelse gennem ${o.domain}.`,
      `Se den og svar her: ${o.link}`,
      "Navn og besked står ikke i mailen, så de bliver hos os. Du logger ind med din e-mail.",
      `Kommer der flere henvendelser inden for et kvarter, får du ikke en ny mail for hver.`,
      "Venlig hilsen\nNextview360",
    ].join("\n\n"),
  };
}
