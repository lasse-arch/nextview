"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { restoreSiteVersion, saveSiteVersion } from "@/lib/actions/sites";

type Version = { number: number; note: string | null; by: string | null; at: string; publishedAt: string | null };
type Props = {
  site: { id: string; slug: string; name: string; domain: string; liveVersion: number | null; liveAt: string | null; liveUrl: string | null };
  versions: Version[];
  shown: number;
  pages: { slug: string; label: string }[];
  json: string;
  canPublish: boolean;
  leads: Lead[];
  visits: { path: string; views: number }[];
};
type Lead = { id: string; name: string; email: string; phone: string | null; company: string | null; interest: string | null; message: string | null; page: string | null; createdAt: string };

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const btn = "rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 hover:bg-slate-50 disabled:opacity-40";
const main = "rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40";

/** The Website-builder for one site: preview on phone and computer, versions, content and publishing. */
export function SiteEditor({ site, versions, shown, pages, json, canPublish, leads, visits }: Props) {
  const router = useRouter();
  const [device, setDevice] = useState<"mobil" | "computer">("mobil");
  const [page, setPage] = useState("");
  const [tab, setTab] = useState<"versioner" | "indhold" | "henvendelser">("versioner");
  const [text, setText] = useState(json);
  const [note, setNote] = useState("");
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [publishing, setPublishing] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const src = `/api/sites/${site.id}/v/${shown}${page ? `/${page}` : ""}`;
  const show = (n: number) => router.push(`/arpo/hjemmesider/${site.id}?v=${n}`);

  const save = () =>
    start(async () => {
      setMessage(null);
      setIssues([]);
      const res = await saveSiteVersion(site.id, text, note);
      if (!res.ok) {
        setMessage({ ok: false, text: res.error });
        setIssues(res.issues ?? []);
        return;
      }
      setNote("");
      setMessage({ ok: true, text: `Gemt som version ${res.number}.` });
      show(res.number);
    });

  const restore = (n: number) =>
    start(async () => {
      setMessage(null);
      const res = await restoreSiteVersion(site.id, n);
      if (!res.ok) return setMessage({ ok: false, text: res.error });
      setMessage({ ok: true, text: `Version ${n} er gendannet som version ${res.number}.` });
      show(res.number);
    });

  async function publish(n: number) {
    setPublishing(n);
    setMessage(null);
    try {
      const res = await fetch(`/api/sites/${site.id}/udgiv`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: n }) });
      const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!res.ok) throw new Error(body?.error ?? "Udgivelsen fejlede.");
      setMessage({ ok: true, text: `Version ${n} er udgivet.` });
      router.refresh();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Udgivelsen fejlede." });
    } finally {
      setPublishing(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-[28px] font-semibold tracking-tight text-slate-900">{site.name}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {site.domain}
            {site.liveVersion ? (
              <>
                {", "}udgivet version {site.liveVersion}
                {site.liveAt && ` ${when(site.liveAt)}`}
                {site.liveUrl && (
                  <>
                    {" "}
                    <a href={site.liveUrl} target="_blank" rel="noopener" className="font-medium text-slate-900 underline">
                      Se den udgivne
                    </a>
                  </>
                )}
              </>
            ) : (
              ", ikke udgivet endnu"
            )}
          </p>
        </div>
        <button type="button" className={main} disabled={!canPublish || publishing !== null} onClick={() => publish(shown)} title={canPublish ? undefined : "Cloudflare er ikke sat op"}>
          {publishing === shown ? "Udgiver…" : `Udgiv version ${shown}`}
        </button>
        {!canPublish && <p className="w-full text-right text-xs text-slate-500">Udgivelse kræver Cloudflare-nøglen i Vercel (CLOUDFLARE_API_TOKEN og CLOUDFLARE_ACCOUNT_ID).</p>}
      </div>

      {message && <p className={`rounded-xl px-4 py-3 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>{message.text}</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {(["mobil", "computer"] as const).map((d) => (
                <button key={d} type="button" onClick={() => setDevice(d)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${device === d ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>
                  {d === "mobil" ? "Mobil" : "Computer"}
                </button>
              ))}
            </div>
            <select value={page} onChange={(e) => setPage(e.target.value)} aria-label="Side" className="min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-sm">
              {pages.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.slug ? `${p.label} (/${p.slug})` : `${p.label} (forsiden)`}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">Version {shown}</span>
          </div>
          {device === "mobil" ? (
            <div className="mx-auto w-[390px] max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
              <iframe key={src} src={src} title="Forhåndsvisning på mobil" className="block h-[72vh] w-full" />
            </div>
          ) : (
            <DesktopFrame src={src} />
          )}
        </section>

        <aside className="min-w-0 space-y-3">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            {(["versioner", "indhold", "henvendelser"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>
                {t === "versioner" ? "Versioner" : t === "indhold" ? "Indhold" : `Henvendelser${leads.length ? ` (${leads.length})` : ""}`}
              </button>
            ))}
          </div>

          {tab === "henvendelser" ? (
            <Inbox leads={leads} visits={visits} live={Boolean(site.liveVersion)} />
          ) : tab === "versioner" ? (
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {versions.map((v) => (
                <li key={v.number} className={`px-4 py-3 ${v.number === shown ? "bg-slate-50" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">
                        Version {v.number}
                        {site.liveVersion === v.number && <span className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">Udgivet</span>}
                      </div>
                      <div className="truncate text-xs text-slate-500">{[v.note, v.by, when(v.at)].filter(Boolean).join(", ")}</div>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {v.number !== shown && (
                      <button type="button" className={btn} onClick={() => show(v.number)}>
                        Vis
                      </button>
                    )}
                    {site.liveVersion !== v.number && (
                      <button type="button" className={btn} disabled={!canPublish || publishing !== null} onClick={() => publish(v.number)}>
                        {publishing === v.number ? "Udgiver…" : "Udgiv"}
                      </button>
                    )}
                    {v.number !== versions[0].number && (
                      <button type="button" className={btn} disabled={pending} onClick={() => restore(v.number)}>
                        Gendan
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
              <p className="text-xs text-slate-500">Hele indholdet: design, virksomhed og sider med blokke. Det tjekkes mod motorens regler, før det gemmes som en ny version. Designstudiet og nextviewAI kommer ovenpå.</p>
              <textarea value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Indhold" className="block h-[52vh] w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-relaxed focus:border-slate-900 focus:outline-none" />
              <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Hvad er ændret, og hvorfor?" aria-label="Note" className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none" />
              <button type="button" className={main} disabled={pending || text === json} onClick={save}>
                {pending ? "Gemmer…" : "Gem som ny version"}
              </button>
              {issues.length > 0 && (
                <ul className="space-y-1 rounded-xl bg-rose-50 p-3 text-xs text-rose-800">
                  {issues.map((i, n) => (
                    <li key={n}>
                      <span className="font-mono">{i.path || "(roden)"}</span>: {i.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** The computer view: the page laid out at 1280 px (as on a laptop) and scaled down to fit, so it is the real desktop layout. */
function DesktopFrame({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setScale(Math.min(1, el.clientWidth / 1280));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={box} className="relative h-[72vh] w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
      <iframe
        key={src}
        src={src}
        title="Forhåndsvisning på computer"
        className="absolute left-0 top-0 block origin-top-left"
        style={{ width: 1280, height: `calc(72vh / ${scale})`, transform: `scale(${scale})` }}
      />
    </div>
  );
}

/** What the published site brings in: messages from its forms, and page views the last 30 days (counted without cookies). */
function Inbox({ leads, visits, live }: { leads: Lead[]; visits: { path: string; views: number }[]; live: boolean }) {
  const total = visits.reduce((n, v) => n + v.views, 0);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="text-sm font-medium text-slate-900">Besøg de sidste 30 dage</div>
        {total ? (
          <>
            <div className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{total.toLocaleString("da-DK")}</div>
            <ul className="mt-2 space-y-1 text-sm">
              {visits.slice(0, 8).map((v) => (
                <li key={v.path} className="flex justify-between gap-2">
                  <span className="truncate text-slate-600">{v.path === "/" ? "Forsiden" : v.path}</span>
                  <span className="tabular-nums text-slate-900">{v.views.toLocaleString("da-DK")}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-1 text-sm text-slate-500">{live ? "Ingen besøg endnu." : "Tælles, når siden er udgivet."}</p>
        )}
        <p className="mt-2 text-xs text-slate-500">Talt uden cookies: kun side og dag, intet om den besøgende.</p>
      </div>
      {leads.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-500">Ingen henvendelser endnu. Beskeder fra sidens formularer kommer her.</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {leads.map((l) => (
            <li key={l.id} className="px-4 py-3 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate font-medium text-slate-900">{l.company ? `${l.name}, ${l.company}` : l.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{when(l.createdAt)}</span>
              </div>
              <div className="truncate text-slate-600">
                <a href={`mailto:${l.email}`} className="underline">
                  {l.email}
                </a>
                {l.phone && (
                  <>
                    {", "}
                    <a href={`tel:${l.phone.replace(/\s+/g, "")}`} className="underline">
                      {l.phone}
                    </a>
                  </>
                )}
              </div>
              {l.interest && <div className="text-xs text-slate-500">{l.interest}</div>}
              {l.message && <p className="mt-1 whitespace-pre-line text-slate-700">{l.message}</p>}
              {l.page && <div className="mt-1 text-xs text-slate-400">Sendt fra {l.page}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
