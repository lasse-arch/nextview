/*
 * The mail a customer's people get when their website report is approved (lib/sites/report-notice.ts).
 * Shown to Lasse and approved before it goes out. Totals only - nothing about a person.
 */
const MONTHS = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];

export function monthName(month: string): string {
  const m = /^\d{4}-(\d{2})/.exec(month);
  return m ? MONTHS[Number(m[1]) - 1] ?? month : month;
}

const n = (x: number) => x.toLocaleString("da-DK");

export function reportNoticeText(o: { domain: string; link: string; launch: boolean; month: string; visits: number; visitsCounted: boolean; actions: number; leads: number }) {
  const when = o.launch ? "Den første måned" : `I ${monthName(o.month)}`;
  return {
    subject: o.launch ? "Rapporten om jeres nye hjemmeside er klar" : `Jeres månedsrapport for ${monthName(o.month)} er klar`,
    body: [
      "Hej",
      o.launch ? `Rapporten om ${o.domain}, en måned efter lanceringen, er klar.` : `Rapporten for ${monthName(o.month)} om ${o.domain} er klar.`,
      `${when} havde siden ${n(o.visits)} ${o.visitsCounted ? "besøg" : "sidevisninger"}, ${n(o.actions)} handlinger (opkald, e-mails og formularer) og ${n(o.leads)} henvendelser.`,
      `Læs hele rapporten med vores vurdering og næste skridt her: ${o.link}`,
      "Du logger ind med din e-mail.",
      "Venlig hilsen\nNextview360",
    ].join("\n\n"),
  };
}
