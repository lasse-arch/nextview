"use client";

import { useState, useTransition } from "react";
import { setSiteFeature } from "@/lib/actions/site-features";
import { checkMailDomain, setFamilyMails, setMailFrom } from "@/lib/actions/site-family-mail";
import type { DnsRecord } from "@/lib/sites/mail-domain";
import { FEATURES, type FeatureId } from "@/lib/sites/features";
import { Group, input, smallBtn } from "./ui";

/*
 * Tilvalg: what this customer's site gets beyond the site itself (lib/sites/features.ts),
 * switched on and off here - not every customer needs them, and the customer can't do it themselves.
 */
export function FeaturesView({ siteId, features: initial, hasDeal, mails }: { siteId: string; features: string[]; hasDeal: boolean; mails?: React.ReactNode }) {
  const [features, setFeatures] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toggle = (f: FeatureId, on: boolean) =>
    start(async () => {
      setError(null);
      const r = await setSiteFeature(siteId, f, on);
      if (r.ok) setFeatures(r.features);
      else setError(r.error);
    });
  return (
    <>
      <p className="px-1 text-[13px] text-[#6e6e73]">Det, kunden får ud over selve hjemmesiden. Slå kun til, det kunden har købt.{hasDeal ? "" : " Siden er ikke koblet til en kunde, så intet vises i /kunde."}</p>
      <Group>
        <div className="-my-1 divide-y divide-black/[.06]">
          {FEATURES.map(([key, name, about]) => {
            const on = features.includes(key);
            return (
              <label key={key} className="flex cursor-pointer items-start gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-medium">{name}</div>
                  <div className="text-[13px] leading-snug text-[#6e6e73]">{about}</div>
                </div>
                <input type="checkbox" role="switch" className="peer sr-only" checked={on} disabled={pending} onChange={(e) => toggle(key, e.target.checked)} aria-label={name} />
                <span aria-hidden className={`mt-0.5 flex h-[26px] w-[44px] flex-none items-center rounded-full p-[2px] transition peer-focus-visible:ring-2 peer-focus-visible:ring-[#0071e3]/50 ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}>
                  <span className={`h-[22px] w-[22px] rounded-full bg-white shadow transition ${on ? "translate-x-[18px]" : ""}`} />
                </span>
              </label>
            );
          })}
        </div>
        {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
      </Group>
      {features.includes("besoeg") && mails}
    </>
  );
}

const STATUS_WORDS: Record<string, string> = { verified: "Godkendt: mailene kommer fra skolens egen adresse", pending: "Venter på, at Resend finder DNS-posterne", not_started: "DNS-posterne skal lægges ind", failed: "Resend fandt ikke posterne. Tjek dem og prøv igen", temporary_failure: "Resend kunne ikke tjekke lige nu. Prøv igen om lidt" };

/** Ønsk et besøg: the families' mails - on/off, the school's own address and its DNS records, and the texts. */
export function FamilyMailsPanel({ siteId, on: initialOn, mailFrom, status: initialStatus, children }: { siteId: string; on: boolean; mailFrom: string | null; status: string | null; children: React.ReactNode }) {
  const [on, setOn] = useState(initialOn);
  const [address, setAddress] = useState(mailFrom ?? "");
  const [status, setStatus] = useState(initialStatus);
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (f: () => Promise<{ ok: true; status?: string | null; records?: DnsRecord[] } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const r = await f();
      if (!r.ok) return setError(r.error);
      if ("status" in r) setStatus(r.status ?? null);
      if (r.records) setRecords(r.records);
    });
  return (
    <>
      <Group title="Mails til familierne">
        <label className="flex cursor-pointer items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-medium">Send mails</div>
            <div className="text-[13px] leading-snug text-[#6e6e73]">Bekræftelse, påmindelse dagen før og tak efter besøget. Slået fra: besøg kan stadig bekræftes, men der går ingen mail.</div>
          </div>
          <input
            type="checkbox"
            role="switch"
            className="peer sr-only"
            checked={on}
            disabled={pending}
            aria-label="Send mails"
            onChange={(e) => {
              const v = e.target.checked;
              run(async () => {
                const r = await setFamilyMails(siteId, v);
                if (r.ok) setOn(v);
                return r;
              });
            }}
          />
          <span aria-hidden className={`mt-0.5 flex h-[26px] w-[44px] flex-none items-center rounded-full p-[2px] transition ${on ? "bg-[#34c759]" : "bg-[#e9e9eb]"}`}>
            <span className={`h-[22px] w-[22px] rounded-full bg-white shadow transition ${on ? "translate-x-[18px]" : ""}`} />
          </span>
        </label>
        <div className="space-y-1.5 border-t border-black/[.06] pt-3">
          <div className="text-[14px] font-medium">Send fra skolens egen adresse</div>
          <p className="text-[13px] leading-snug text-[#6e6e73]">Indtil domænet er godkendt hos Resend, kommer mailene fra besoeg@nextview360.dk i skolens navn, og svar går til skolen.</p>
          <div className="flex gap-2">
            <input className={`${input} flex-1`} value={address} placeholder="kontor@skolen.dk" onChange={(e) => setAddress(e.target.value)} />
            <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => setMailFrom(siteId, address))}>
              Gem
            </button>
          </div>
          {status && (
            <div className="flex items-center gap-2 text-[13px]">
              <span className={`h-2 w-2 flex-none rounded-full ${status === "verified" ? "bg-[#34c759]" : status === "failed" ? "bg-[#ff3b30]" : "bg-[#ff9500]"}`} />
              <span className="flex-1">{STATUS_WORDS[status] ?? status}</span>
              {status !== "verified" && (
                <button type="button" className={smallBtn} disabled={pending} onClick={() => run(() => checkMailDomain(siteId))}>
                  {records.length ? "Tjek igen" : "Vis DNS-poster"}
                </button>
              )}
            </div>
          )}
          {records.length > 0 && status !== "verified" && (
            <div className="overflow-x-auto rounded-xl bg-[#f7f7f9] p-2 text-[12px]">
              <table className="w-full">
                <thead className="text-left text-[#8e8e93]">
                  <tr>
                    <th className="px-1.5 py-1">Type</th>
                    <th className="px-1.5 py-1">Navn</th>
                    <th className="px-1.5 py-1">Værdi</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r, i) => (
                    <tr key={i} className="align-top">
                      <td className="px-1.5 py-1 font-medium">
                        {r.type}
                        {r.priority != null ? ` ${r.priority}` : ""}
                      </td>
                      <td className="select-all break-all px-1.5 py-1 font-mono">{r.name}</td>
                      <td className="select-all break-all px-1.5 py-1 font-mono">{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {error && <p className="text-[13px] text-[#d70015]">{error}</p>}
      </Group>
      <Group title="Teksterne">{children}</Group>
    </>
  );
}
