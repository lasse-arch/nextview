/*
 * The privacy notice for employees ("Sådan behandler Nextview360 dine personoplysninger som medarbejder") - approved by
 * Lasse 30 Nov 2026, Zenegy as the payroll system approved 14 Dec 2026. Changes need his approval again. Shown under Mig → Privatliv; the employment contract refers to it.
 */

export type PrivacySection = { title: string; paragraphs?: string[]; bullets?: string[]; after?: string[] };

/** When the notice last changed: employees who haven't opened it since see "opdateret" under Mig. */
/**
 * Payslips shown under Mig, fetched from Zenegy and never stored (approved text 14 Dec 2026) - switch on together
 * with the payslip card, and move PRIVACY_NOTICE_UPDATED to that day.
 */
export const PAYSLIPS_IN_ARPO = false;

export const PRIVACY_NOTICE_UPDATED = new Date("2026-12-14T00:00:00Z");

export const PRIVACY_NOTICE_TITLE = "Sådan behandler Nextview360 dine personoplysninger som medarbejder";

export const PRIVACY_NOTICE: PrivacySection[] = [
  { title: "Hvem er dataansvarlig", paragraphs: ["Nextview360 ApS, CVR 46452445, Danmarksgade 23, st., 9000 Aalborg. Kontakt: lasse@nextview360.dk."] },
  {
    title: "Hvilke oplysninger vi behandler",
    bullets: [
      "Navn, privat e-mail, arbejds-e-mail, telefon og adresse.",
      "Ansættelsen: stilling, opgaver, start- og slutdato, prøvetid, arbejdstid, leder og din underskrevne ansættelseskontrakt.",
      "Løn, pension, provision, særlige vilkår (fx garantiløn) og lønhistorik.",
      "Din registrerede arbejdstid.",
      "Fravær, herunder at du er syg. Vi registrerer aldrig, hvorfor du er syg.",
      "Kørsel i egen bil: dato, start og mål, kilometer og bilens nummerplade, så vi kan udbetale kørepenge.",
      "Hvis du filmer: de dage og tidsrum, du har meldt dig ledig, og de opgaver, du er booket på.",
      "Hvad du arbejder med i Arpo, fx kunder, deals, mails til kunder og timer på kunder.",
      "Log over, hvornår du logger ind i Arpo.",
      "CPR-nummer og bankkonto ligger kun i vores lønsystem, Zenegy, ikke i Arpo.",
    ],
  },
  {
    title: "Hvorfor og med hvilken ret",
    bullets: [
      "For at opfylde ansættelseskontrakten og betale løn, provision og kørepenge: databeskyttelsesforordningen art. 6, stk. 1, litra b.",
      "For at overholde loven: art. 6, stk. 1, litra c. Det gælder bl.a. arbejdstidsloven (registrering af arbejdstid), ferieloven, skatte- og bogføringsreglerne og reglerne for skattefri kørepenge.",
      "Sygefravær: art. 9, stk. 2, litra b, og databeskyttelseslovens § 12.",
      "For at drive virksomheden og beskytte vores systemer: art. 6, stk. 1, litra f (legitim interesse), fx log over login og planlægning af opgaver.",
    ],
  },
  {
    title: "Hvem får oplysningerne",
    bullets: [
      `Vores lønsystem Zenegy, som behandler oplysningerne for os efter en databehandleraftale. Arpo sender selv dine stamdata (uden CPR-nummer og bankkonto), godkendt fravær, godkendt kørsel, timer og provision til Zenegy, så lønnen kan beregnes.${PAYSLIPS_IN_ARPO ? " Når du åbner en lønseddel under Mig i Arpo, hentes den direkte fra Zenegy og vises kun for dig. Arpo gemmer den ikke." : ""} Herudover får vores pensionsselskab, Skattestyrelsen og vores revisor oplysningerne.`,
      "Vores IT-leverandører, som behandler oplysningerne for os efter en databehandleraftale: Vercel (drift af Arpo), Neon (database i EU, Frankfurt), Google Workspace (din arbejdskonto, e-mail, kalender og Drev, hvor din kontrakt også gemmes), DocuSeal (underskrift af kontrakter), Resend (mails fra Arpo) og Dinero (bogføring af kørepenge).",
      "Vercel og Google kan behandle oplysninger i USA. Det sker under EU-US Data Privacy Framework.",
    ],
  },
  {
    title: "Hvor længe vi gemmer dem",
    bullets: [
      "Din adgang til Arpo og din arbejdskonto hos Google lukkes, når din sidste arbejdsdag er slut. Mails og filer på kontoen bevares hos os.",
      "Oplysninger om din ansættelse gemmer vi i 5 år efter, at den er ophørt. Derefter sletter Arpo automatisk løn, fravær, kørsel, noter, tjeklister og dokumenter. Kun navn, stilling og datoer bevares.",
      "Registreret arbejdstid gemmes i 5 år, som arbejdstidsloven kræver, og slettes derefter.",
      "Lønbilag gemmes i Zenegy efter bogføringslovens regler (5 år).",
    ],
  },
  {
    title: "Dine rettigheder",
    paragraphs: [
      "Du kan få indsigt i dine oplysninger og få forkerte oplysninger rettet. I visse tilfælde kan du få dem slettet eller begrænset, gøre indsigelse og få dem udleveret (dataportabilitet). Meget kan du selv se under Mig i Arpo. Skriv til lasse@nextview360.dk for resten. Du kan klage til Datatilsynet, www.datatilsynet.dk.",
    ],
  },
];

/** The start checklist's step it fulfils (lib/hr.ts) - done once the employee has opened it. */
export const PRIVACY_TASK_LABEL = "Privatlivsmeddelelse givet til medarbejderen";
