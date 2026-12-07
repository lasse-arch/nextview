"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveMailTextsAsCustomer } from "@/lib/actions/site-family-mail-customer";
import { saveMailTextsAsTeam } from "@/lib/actions/site-family-mail";
import { FAMILY_MAIL_NAMES, FAMILY_MAILS, fillText, PLACEHOLDERS, policyLine, STANDARD_TEXTS, TOUR_LINK_NOTICE, type FamilyMailKey, type MailText, type VisitSettings } from "@/lib/sites/family-mail-text";

/*
 * The school words its own mails to the families (Ønsk et besøg) and the practical words they fill in - on the
 * customer's page (/kunde, "Mails") and in the Website-builder. Each text starts as the standard one; "Brug
 * standardteksten" goes back. The preview shows the words in brackets, as the family will get them filled in.
 */

const field = "w-full rounded-xl bg-[#f2f2f4] px-3 py-2 text-[14px] text-[#1d1d1f] outline-none focus:ring-2 focus:ring-[#0071e3]/40 disabled:opacity-60";
const label = "block text-[13px] font-medium text-[#6e6e73]";
const SETTING_FIELDS: [keyof VisitSettings, string, string, boolean][] = [
  ["host", "Hvem tager imod (standard)", "Fx Mette, forstander. Kan ændres på hvert besøg.", false],
  ["address", "Adresse", "Tom = adressen på hjemmesiden.", false],
  ["phone", "Telefon", "Tom = telefonen på hjemmesiden.", false],
  ["replyTo", "Svar går til", "Den mailadresse, familierne svarer til.", false],
  ["parking", "Parkering", "Hvor familien parkerer, og hvor de går hen.", true],
  ["program", "Programmet", "Hvad der skal ske under besøget.", true],
  ["tourUrl", "Link til den virtuelle tour", "Bruges i takken efter besøget.", false],
];

export function FamilyMailEditor({ siteId, texts: initial, settings: initialSettings, as, sender, policyUrl = null }: { policyUrl?: string | null; siteId: string; texts: Partial<Record<FamilyMailKey, MailText>>; settings: VisitSettings; as: "customer" | "team" | "view"; sender: { name: string; address: string; own: boolean } | null }) {
  const router = useRouter();
  const [texts, setTexts] = useState<Record<FamilyMailKey, MailText>>(() => Object.fromEntries(FAMILY_MAILS.map((k) => [k, initial[k] ?? STANDARD_TEXTS[k]])) as Record<FamilyMailKey, MailText>);
  const [settings, setSettings] = useState(initialSettings);
  const [open, setOpen] = useState<FamilyMailKey>("bekraeft");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const can = as !== "view";
  const t = texts[open];
  const isStandard = t.subject === STANDARD_TEXTS[open].subject && t.body === STANDARD_TEXTS[open].body;
  const preview = Object.fromEntries(PLACEHOLDERS.map(([k, about]) => [k, `[${about.split(/, (?:fx|som) /)[0]}]`]));

  const save = () =>
    start(async () => {
      setMsg(null);
      // Only what differs from the standard is kept as the school's own.
      const own = Object.fromEntries(FAMILY_MAILS.filter((k) => texts[k].subject !== STANDARD_TEXTS[k].subject || texts[k].body !== STANDARD_TEXTS[k].body).map((k) => [k, texts[k]]));
      const r = await (as === "customer" ? saveMailTextsAsCustomer : saveMailTextsAsTeam)(siteId, own, settings);
      setMsg(r.ok ? { ok: true, text: "Gemt." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });

  return (
    <div className="@container space-y-5">
      {sender && (
        <p className="text-[14px] text-[#6e6e73]">
          Mailene sendes fra <span className="font-medium text-[#1d1d1f]">{sender.name} &lt;{sender.address}&gt;</span>
          {sender.own ? "." : ". Når jeres eget domæne er sat op, kommer de fra jeres egen adresse."}
        </p>
      )}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
        {FAMILY_MAILS.map((k) => (
          <button key={k} type="button" onClick={() => setOpen(k)} className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium ${open === k ? "bg-[#1d1d1f] text-white" : "bg-[#f2f2f4] text-[#1d1d1f] hover:bg-[#e8e8ed]"}`}>
            {FAMILY_MAIL_NAMES[k].name}
          </button>
        ))}
      </div>
      <div className="grid gap-5 @3xl:grid-cols-2">
        <div className="space-y-3">
          <p className="text-[13px] text-[#6e6e73]">{FAMILY_MAIL_NAMES[open].when}</p>
          <label className={label}>
            Emne
            <input className={`${field} mt-1`} value={t.subject} maxLength={200} disabled={!can} onChange={(e) => setTexts({ ...texts, [open]: { ...t, subject: e.target.value } })} />
          </label>
          <label className={label}>
            Tekst
            <textarea className={`${field} mt-1 min-h-[300px] leading-relaxed`} value={t.body} maxLength={5000} disabled={!can} onChange={(e) => setTexts({ ...texts, [open]: { ...t, body: e.target.value } })} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            {PLACEHOLDERS.map(([k, about]) => (
              <span key={k} title={about} className="rounded-md bg-[#f2f2f4] px-1.5 py-0.5 font-mono text-[12px] text-[#3a3a3c]">
                {`{${k}}`}
              </span>
            ))}
          </div>
          <p className="text-[12px] text-[#8e8e93]">Ordene i {"{klammer}"} bliver udfyldt for hver familie. En linje, hvor der ikke er noget at udfylde, bliver udeladt.</p>
          {can && !isStandard && (
            <button type="button" className="text-[13px] font-medium text-[#0071e3]" onClick={() => setTexts({ ...texts, [open]: STANDARD_TEXTS[open] })}>
              Brug standardteksten
            </button>
          )}
        </div>
        <div>
          <div className={label}>Sådan ser den ud</div>
          <div className="mt-1 rounded-2xl bg-white p-4 text-[14px] ring-1 ring-black/[.08]">
            <p className="border-b border-black/[.06] pb-2 font-semibold">{fillText(t.subject, preview)}</p>
            <p className="whitespace-pre-line pt-3 leading-relaxed text-[#1d1d1f]">{fillText(t.body, { ...preview, ...Object.fromEntries(Object.entries(settings).filter(([, v]) => v).map(([k, v]) => [{ host: "vært", address: "adresse", phone: "telefon", parking: "parkering", program: "program", tourUrl: "link" }[k] ?? k, v])) })}
              {/^https:\/\//.test(settings.tourUrl) && t.body.includes("{link}") && `\n\n${policyUrl ? policyLine(policyUrl) : TOUR_LINK_NOTICE}`}</p>
          </div>
        </div>
      </div>
      <div>
        <h3 className="text-[15px] font-semibold">Det praktiske</h3>
        <p className="text-[13px] text-[#6e6e73]">Det, der bliver sat ind i mailene.</p>
        <div className="mt-2 grid gap-3 @md:grid-cols-2">
          {SETTING_FIELDS.map(([k, name, hint, long]) => (
            <label key={k} className={`${label} ${long ? "@md:col-span-2" : ""}`}>
              {name}
              {long ? (
                <textarea className={`${field} mt-1`} rows={3} value={settings[k]} disabled={!can} maxLength={k === "program" ? 800 : 400} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} />
              ) : (
                <input className={`${field} mt-1`} value={settings[k]} disabled={!can} maxLength={k === "tourUrl" ? 300 : 200} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} />
              )}
              <span className="mt-0.5 block text-[12px] font-normal text-[#8e8e93]">{hint}</span>
            </label>
          ))}
        </div>
      </div>
      {can && (
        <div className="flex items-center gap-3">
          <button type="button" disabled={pending} onClick={save} className="rounded-full bg-[#1d1d1f] px-5 py-2 text-[14px] font-semibold text-white disabled:opacity-40">
            {pending ? "Gemmer…" : "Gem"}
          </button>
          {msg && <span className={`text-[14px] ${msg.ok ? "text-[#248a3d]" : "text-[#d70015]"}`}>{msg.text}</span>}
        </div>
      )}
    </div>
  );
}
