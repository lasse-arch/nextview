"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { bringInOwnSite, createSite } from "@/lib/actions/sites";

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);

/** A new site (the customer's name and domain), or nextview360.dk brought in from the engine as site #0. */
export function NewSite({ hasOwn }: { hasOwn: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = "block w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2.5 text-[15px] focus:border-slate-900 focus:outline-none";

  const run = (fn: () => Promise<{ ok: true; id: string } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.ok) router.push(`/arpo/hjemmesider/${res.id}`);
      else setError(res.error);
    });

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      {!open ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setOpen(true)} className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white">
            Ny hjemmeside
          </button>
          {!hasOwn && (
            <button type="button" disabled={pending} onClick={() => run(bringInOwnSite)} className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-900 disabled:opacity-40">
              {pending ? "Henter…" : "Hent nextview360.dk"}
            </button>
          )}
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => createSite({ name, domain, slug: slug || slugOf(name) }));
          }}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium text-slate-700">
              Kundens navn
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={`mt-1 ${field}`} autoFocus />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Domæne
              <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="firma.dk" inputMode="url" autoCapitalize="none" className={`mt-1 ${field}`} />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Kort navn
              <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder={slugOf(name) || "firma"} maxLength={40} autoCapitalize="none" className={`mt-1 ${field}`} />
            </label>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={pending || !name.trim() || !domain.trim()} className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
              {pending ? "Opretter…" : "Opret"}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600">
              Fortryd
            </button>
          </div>
        </form>
      )}
      {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
