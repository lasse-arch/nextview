import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { dealName } from "@/lib/labels";
import { auditState, type AuditResult } from "@/lib/seo-audit/run";
import type { Scores, Severity } from "@/lib/seo-audit/checks";
import { AREA_NAMES, PRIORITY_NAMES, REC_AREA_NAMES, SEVERITY_NAMES, settled, wordPlace } from "@/lib/seo-audit/labels";
import { CONVERSION_POINTS, type Internal } from "@/lib/seo-audit/ai";
import { SEO_AUDIT_MAIL_APPROVED } from "@/lib/seo-audit/mail";
import { NewAudit } from "../new-audit";
import { ScoreRings } from "../score";
import { AuditActions, DeepCard, ExtendedCard, Poll } from "./audit-actions";
import { extendedState } from "@/lib/seo-audit/extended-start";
import { ESTIMATE_DKK, type ExtendedResult } from "@/lib/seo-audit/extended";
import { ExtendedReport } from "./extended-report";
import { autoDeep, deepState } from "@/lib/seo-audit/deep-state";
import type { DeepResult } from "@/lib/seo-audit/deep";
import { DeepReport } from "./deep-report";

export const metadata = { title: "Analyse" };

const pathOf = (u: string) => {
  try {
    const x = new URL(u);
    return x.pathname === "/" ? "Forsiden" : decodeURIComponent(x.pathname);
  } catch {
    return u;
  }
};
const SEV: Record<Severity, string> = { high: "bg-rose-50 text-rose-700", medium: "bg-amber-50 text-amber-800", low: "bg-slate-100 text-slate-600" };
const PLACE = { good: "bg-emerald-50 text-emerald-700", ok: "bg-amber-50 text-amber-700", bad: "bg-rose-50 text-rose-700", none: "bg-slate-100 text-slate-600" } as const;
const PRIO: Record<1 | 2 | 3, string> = { 1: "bg-rose-50 text-rose-700", 2: "bg-amber-50 text-amber-800", 3: "bg-slate-100 text-slate-600" };

/** A Lighthouse score as Google colours it: 90+ green, 50-89 orange, under 50 red. */
function lhScore(n: number | null | undefined) {
  if (n == null) return <span className="text-slate-400">-</span>;
  const tone = n >= 90 ? "bg-emerald-50 text-emerald-700" : n >= 50 ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>{n}</span>;
}

function Section({ title, children, sub }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export default async function SeoAuditPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/arpo");
  const { id } = await params;
  const a = await prisma.seoAudit.findUnique({
    where: { id: String(id) },
    include: { deal: { select: { id: true, companyName: true, displayName: true, contactEmail: true } }, createdBy: { select: { name: true } } },
  });
  if (!a) notFound();
  const state = auditState(a);
  const head = (
    <div>
      <Link href="/arpo/seo" className="text-sm text-slate-500 hover:text-slate-900">← Analyse</Link>
      <h1 className="mt-1 break-words text-[26px] font-semibold tracking-tight text-slate-900">{a.host}</h1>
      <p className="mt-0.5 text-sm text-slate-500">
        {a.deal ? <Link href={`/arpo/deals/${a.deal.id}`} className="underline-offset-2 hover:underline">{dealName(a.deal)}</Link> : "Ikke koblet til en kunde"}
        {`, ${a.createdAt.toLocaleDateString("da-DK", { day: "numeric", month: "long", year: "numeric" })}${a.createdBy ? `, ${a.createdBy.name}` : ""}`}
      </p>
    </div>
  );

  if (state === "RUNNING")
    return (
      <div className="space-y-6">
        {head}
        <Poll />
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-slate-900" />
          <p className="mt-3 font-medium text-slate-900">Analysen kører</p>
          <p className="mt-1 text-sm text-slate-500">Siderne læses, og nextviewAI søger som en kunde. Rapporten kommer om 2-4 minutter, og derefter går analysen i dybden i 3-5 minutter mere. Siden opdaterer sig selv, og I kan godt gå fra den imens.</p>
        </div>
      </div>
    );

  if (state === "FAILED" || !a.result || !a.scores)
    return (
      <div className="space-y-6">
        {head}
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{a.error ?? "Analysen blev ikke færdig."}</div>
        <NewAudit dealId={a.dealId ?? undefined} initialUrl={a.url} initialQuestion={a.question ?? ""} initialKind={a.kind} initialAbout={a.about ?? ""} label="Prøv igen" />
      </div>
    );

  const r = a.result as unknown as AuditResult;
  const s = a.scores as unknown as Scores;
  const found = r.ai?.searches.filter((x) => x.position != null).length ?? 0;
  const blocked = r.site.aiBots.filter((b) => !b.allowed);
  const internal = a.internal as unknown as Internal | null;
  const VERDICT = { ja: "bg-emerald-100 text-emerald-800", måske: "bg-amber-100 text-amber-800", nej: "bg-rose-100 text-rose-800" } as const;
  const shopPages = r.pages.filter((p) => p.kind === "product" || p.kind === "category");

  return (
    <div className="space-y-5">
      {head}

      <ScoreRings items={[["SEO", s.seo], ["AI-synlighed", s.geo], ["Teknik", s.tech], ["Indhold", s.content], ...(s.shop != null ? [["Webshop", s.shop] as [string, number]] : [])]} total={s.total} />

      <AuditActions
        id={a.id}
        url={a.url}
        dealId={a.dealId}
        dealLabel={a.deal ? dealName(a.deal) : null}
        shared={Boolean(a.sharedAt)}
        sentAt={a.sentAt?.toISOString() ?? null}
        sentTo={a.sentTo}
        defaultTo={a.deal?.contactEmail ?? ""}
        mailApproved={SEO_AUDIT_MAIL_APPROVED}
        question={a.question}
        kind={a.kind}
        about={a.about}
      />

      <DeepCard id={a.id} state={deepState(a)} error={a.deepError} finishedAt={a.deepFinishedAt?.toISOString() ?? null} auto={autoDeep(a)} />
      <ExtendedCard id={a.id} state={extendedState(a)} error={a.extendedError} price={ESTIMATE_DKK} deepReady={deepState(a) === "DONE" || deepState(a) === "FAILED"} />

      {(internal || a.question || a.about || a.kind) && (
        <section className="rounded-2xl border-2 border-dashed border-violet-300 bg-violet-50/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-slate-900">Kun til os</h2>
            <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-800">Kommer aldrig i PDF&apos;en eller hos kunden</span>
            {internal && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${VERDICT[internal.verdict]}`}>Kan vi gøre en forskel: {internal.verdict}</span>}
          </div>
          {a.about && <p className="mt-2 text-sm text-slate-500">Virksomheden: <span className="text-slate-700">{a.about}</span></p>}
          {a.kind && <p className="mt-1 text-sm text-slate-500">Webshop: <span className="text-slate-700">{a.kind === "shop" ? "ja, markeret af jer" : "nej, markeret af jer"}</span></p>}
          {a.question && <p className="mt-2 text-sm text-slate-500">Spørgsmål: <span className="text-slate-700">{a.question}</span></p>}
          {internal ? (
            <div className="mt-3 space-y-4 text-[15px] leading-relaxed text-slate-800">
              {internal.answer && <p className="whitespace-pre-line">{internal.answer}</p>}
              {internal.bigWins.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">De største løft</h3>
                  <ol className="mt-1 space-y-2">
                    {internal.bigWins.map((w, i) => (
                      <li key={i} className="rounded-xl bg-white p-3">
                        <div className="font-medium">{i + 1}. {w.title}</div>
                        {w.why && <p className="mt-0.5 text-sm text-slate-600">{w.why}</p>}
                        {w.effect && <p className="mt-0.5 text-sm text-violet-800">Effekt: {w.effect}</p>}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {internal.weBuild && <div><h3 className="text-sm font-semibold text-slate-900">Det ville vi bygge</h3><p className="mt-0.5 whitespace-pre-line text-sm">{internal.weBuild}</p></div>}
              {internal.estimate && <div><h3 className="text-sm font-semibold text-slate-900">Omfang</h3><p className="mt-0.5 text-sm">{internal.estimate}</p></div>}
              {internal.pitch && <div><h3 className="text-sm font-semibold text-slate-900">Til mødet</h3><p className="mt-0.5 text-sm italic">{internal.pitch}</p></div>}
              {internal.risks && <div><h3 className="text-sm font-semibold text-slate-900">Risici</h3><p className="mt-0.5 text-sm">{internal.risks}</p></div>}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">{r.ai || r.aiError ? "nextviewAI svarede ikke på spørgsmålet denne gang. Kør analysen igen." : "nextviewAI er ikke sat op, så spørgsmålet er ikke besvaret."}</p>
          )}
        </section>
      )}


      {a.summary && (
        <div className="rounded-2xl bg-slate-50 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-900">Kort fortalt</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-slate-700">{a.summary}</p>
        </div>
      )}
      {r.aiError && <p className="text-sm text-amber-700">nextviewAI-delen fejlede ({r.aiError}). Resten af analysen er med.</p>}
      {!r.ai && !r.aiError && <p className="text-sm text-slate-500">nextviewAI er ikke sat op, så der er ingen AI-søgninger og anbefalinger i denne analyse.</p>}

      {r.ai?.recommendations.length ? (
        <Section title="Det vigtigste at gøre">
          <ol className="divide-y divide-slate-100">
            {r.ai.recommendations.map((x, i) => (
              <li key={i} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <span className={`mt-0.5 h-fit shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${PRIO[x.priority]}`}>{PRIORITY_NAMES[x.priority]}</span>
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">{x.title} <span className="text-xs font-normal text-slate-400">{REC_AREA_NAMES[x.area] ?? ""}</span></div>
                  {x.why && <p className="mt-0.5 text-sm text-slate-500">{x.why}</p>}
                  {x.how && <p className="mt-1 text-sm text-slate-700">{x.how}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {r.ai?.ux?.length ? (
        <Section title="Sådan er siden at bruge" sub={`Set af nextviewAI på skærmbilleder af ${[...new Set((r.shots ?? []).map((x) => x.label.toLowerCase()))].join(", ") || "siden"} på mobil og computer.`}>
          <ul className="divide-y divide-slate-100">
            {r.ai.ux.map((x, i) => (
              <li key={i} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-medium text-slate-900">{x.title}</span>
                  <span className="text-xs text-slate-500">{[x.where, x.device === "begge" ? "mobil og computer" : x.device].filter(Boolean).join(", ")}</span>
                </div>
                {x.detail && <p className="mt-0.5 text-sm text-slate-600">{x.detail}</p>}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {r.ai?.conversion && (
        <Section title="Er butikken nem at købe i?" sub={`nextviewAI's vurdering ud fra skærmbillederne på ${CONVERSION_POINTS.length} faste punkter${r.ai.conversion.score != null ? `: ${r.ai.conversion.score}/100. Den tæller halvt i webshop-scoren` : ""}.`}>
          <ul className="divide-y divide-slate-100">
            {r.ai.conversion.points.map((x) => {
              const label = CONVERSION_POINTS.find(([k]) => k === x.key)?.[1] ?? x.key;
              return (
                <li key={x.key} className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900">{label}</span>
                    {x.note && <span className="block text-sm text-slate-600">{x.note}</span>}
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${x.grade === 2 ? "bg-emerald-50 text-emerald-700" : x.grade === 1 ? "bg-amber-50 text-amber-700" : x.grade === 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-500"}`}>{x.grade === 2 ? "Godt" : x.grade === 1 ? "Halvt" : x.grade === 0 ? "Mangler" : "Ikke set"}</span>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {r.shop?.isShop && (
        <Section title="Webshop" sub={`${r.shop.platform ?? "Ukendt system"}. ${shopPages.filter((p) => p.kind === "product").length} produktsider og ${shopPages.filter((p) => p.kind === "category").length} kategorisider blandt de læste.`}>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {([
              ["Søgning", r.pages.some((p) => p.signals?.search)],
              ["Filtre på kategorierne", shopPages.some((p) => p.kind === "category" && p.signals?.filters)],
              ["Sortering på kategorierne", shopPages.some((p) => p.kind === "category" && p.signals?.sorting)],
              ["Fri fragt nævnt", r.pages.some((p) => p.signals?.freeShipping)],
              ["Leveringstid ved produktet", shopPages.some((p) => p.kind === "product" && p.signals?.deliveryTime)],
              ["Lagerstatus ved produktet", shopPages.some((p) => p.kind === "product" && p.signals?.stock)],
              ["Størrelsesguide", shopPages.some((p) => p.kind === "product" && p.signals?.sizeGuide)],
              ["Anmeldelser ved produktet", shopPages.some((p) => p.kind === "product" && p.signals?.productReviews)],
              ["Telefon eller chat", r.pages.some((p) => p.signals?.contact)],
              ["Produktdata med pris", shopPages.some((p) => p.kind === "product" && p.products.price)],
              ["Lagerstatus i produktdata", shopPages.some((p) => p.kind === "product" && p.products.availability)],
              ["Brødkrummer", shopPages.some((p) => p.signals?.breadcrumbs)],
              ["Anmeldelser", r.pages.some((p) => p.signals?.reviews)],
              ["Fragt og retur nævnt", r.pages.some((p) => p.signals?.shipping && p.signals?.returns)],
              ["Betalingsmåder vist", r.pages.some((p) => p.signals?.payment)],
            ] as const).map(([label, ok]) => (
              <div key={label} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
                <span className="text-slate-800">{label}</span>
                <span className={`text-xs font-semibold ${ok ? "text-emerald-700" : "text-rose-700"}`}>{ok ? "Ja" : "Nej"}</span>
              </div>
            ))}
          </div>
          {r.pages[0] && <p className="mt-3 text-sm text-slate-500">Menuen på forsiden har {r.pages[0].navLinks} links.</p>}
        </Section>
      )}

      {r.market && (r.market.words.length > 0 || r.market.rivals.length > 0 || r.market.own) && (
        <Section
          title="Konkurrenterne på Google"
          sub={`Googles egne resultater i Danmark (DataForSEO).${r.market.own ? ` Siden får anslået ${r.market.own.etv.toLocaleString("da-DK")} besøg om måneden fra Google og er i top 10 på ${r.market.own.top10} søgeord.` : ""}`}
        >
          {r.market.words.length > 0 && (
            <>
              <h3 className="mb-1 text-sm font-semibold text-slate-700">{r.market.source === "google" ? "Deres søgeord og kundernes søgninger, og hvem der ligger over" : "Søgningerne, og hvem der ligger øverst"}</h3>
              <ul className="mb-4 divide-y divide-slate-100">
                {r.market.words.map((w) => (
                  <li key={w.keyword} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block text-[15px] text-slate-900">
                          {w.keyword}
                          {w.brand && <span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 align-middle text-[11px] font-medium text-slate-600">Deres navn</span>}
                          {w.from === "ai" && <span className="ml-2 rounded-full bg-violet-50 px-1.5 py-0.5 align-middle text-[11px] font-medium text-violet-700">Kundesøgning</span>}
                        </span>
                        <span className="block text-xs text-slate-500">{w.volume != null ? `${w.volume.toLocaleString("da-DK")} søgninger om måneden` : "Søgninger ukendt"}</span>
                      </span>
                      {(() => {
                        const pl = wordPlace(w);
                        return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${PLACE[pl.tone]}`}>{pl.text}</span>;
                      })()}
                    </div>
                    {w.above.length > 0 && <div className="mt-0.5 text-xs text-slate-500">{w.position != null ? "Over dem" : "Øverst"}: {w.above.map((x) => `${x.domain} (${x.rank})${x.portal ? ", portal" : ""}`).join(", ")}</div>}
                    {(() => {
                      const sw = settled(w);
                      if (sw.checked === "google" && w.labs != null) return <div className="mt-0.5 text-xs text-slate-400">Googles data ellers: nr. {w.labs}. Tallet ovenfor er målt nu.</div>;
                      if (sw.checked === "estimate" && w.checked === "google") return <div className="mt-0.5 text-xs text-slate-400">Opslaget i Google lige nu kunne ikke bekræfte placeringen, så tallet er Googles egne data.</div>;
                      if (sw.checked === "failed" && w.checked === "google") return <div className="mt-0.5 text-xs text-slate-400">Googles liste kom ikke ordentligt tilbage. Kør analysen igen for at måle søgningen.</div>;
                      return null;
                    })()}
                  </li>
                ))}
              </ul>
            </>
          )}
          {r.market.rivals.length > 0 && (
            <>
              <h3 className="mb-1 text-sm font-semibold text-slate-700">Sider på de samme søgninger</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-1 pr-3 font-medium">Side</th>
                      <th className="py-1 pr-3 text-right font-medium">{r.market.sharedEtv ? "Besøg fra de samme søgninger om måneden" : "Besøg fra Google om måneden"}</th>
                      <th className="py-1 pr-3 text-right font-medium">Fælles søgeord</th>
                      <th className="py-1 text-right font-medium">Gns. placering</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {r.market.own && (
                      <tr className="font-semibold text-slate-900">
                        <td className="py-1.5 pr-3">{r.site.host} (dem{r.market.sharedEtv ? ", alle søgninger" : ""})</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{r.market.own.etv.toLocaleString("da-DK")}</td>
                        <td className="py-1.5 pr-3 text-right">-</td>
                        <td className="py-1.5 text-right">-</td>
                      </tr>
                    )}
                    {r.market.rivals.map((x) => (
                      <tr key={x.domain} className="text-slate-700">
                        <td className="py-1.5 pr-3">
                          {x.domain}
                          {x.portal && <span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">Portal</span>}
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{x.etv.toLocaleString("da-DK")}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{x.shared}</td>
                        <td className="py-1.5 text-right tabular-nums">{x.avgPosition.toLocaleString("da-DK")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-slate-500">Besøgene er Googles data omregnet til et skøn, ikke målte tal.{r.market.sharedEtv ? " For de andre sider tæller kun de søgninger, de deler med kunden. Portaler som Tripadvisor og Wolt er med, men er ikke konkurrenter på samme måde." : ""}</p>
            </>
          )}
        </Section>
      )}

      {r.ai?.searches.length ? (
        <Section title="Bliver de fundet, når kunder spørger?" sub={`Siden var blandt resultaterne i ${found} af ${r.ai.searches.length} søgninger.`}>
          <ul className="divide-y divide-slate-100">
            {r.ai.searches.map((x, i) => (
              <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[15px] text-slate-900">{x.query}</span>
                  {x.position != null ? <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Nr. {x.position}{x.google ? " på Google" : ""}</span> : <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">Ikke fundet</span>}
                </div>
                <div className="mt-0.5 truncate text-xs text-slate-500">{x.top.filter((t) => t.host !== r.site.host).slice(0, 4).map((t) => t.host).join(", ")}</div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {r.pagespeed && (
        <Section title="Google Lighthouse" sub={`Googles egen test af forsiden. ${r.pagespeed.field ? "Tiderne er målt hos rigtige besøgende i Chrome." : "Tiderne er fra testen."}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="py-1 font-medium"></th>
                  <th className="py-1 font-medium">Mobil</th>
                  <th className="py-1 font-medium">Computer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(
                  [
                    ["Hastighed", "performance"],
                    ["Tilgængelighed", "accessibility"],
                    ["God praksis", "bestPractices"],
                    ["SEO", "seo"],
                  ] as const
                ).map(([name, k]) => (
                  <tr key={k}>
                    <td className="py-1.5 text-slate-700">{name}</td>
                    <td className="py-1.5">{lhScore(k === "performance" ? r.pagespeed!.score : r.pagespeed!.mobile?.[k])}</td>
                    <td className="py-1.5">{lhScore(r.pagespeed!.desktop?.[k])}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm text-slate-600">
            {[
              r.pagespeed.lcpMs != null ? `Største element vist: ${(r.pagespeed.lcpMs / 1000).toFixed(1)} sek.` : "",
              r.pagespeed.fcpMs != null ? `Første indhold: ${(r.pagespeed.fcpMs / 1000).toFixed(1)} sek.` : "",
              r.pagespeed.tbtMs != null ? `Blokeret: ${r.pagespeed.tbtMs} ms.` : "",
              r.pagespeed.cls != null ? `Siden hopper (CLS): ${r.pagespeed.cls.toFixed(2)}.` : "",
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
          {r.pagespeed.fixes?.length ? (
            <>
              <p className="mt-3 text-sm font-medium text-slate-900">Det, der vil gøre den hurtigere på mobil</p>
              <ul className="mt-1 divide-y divide-slate-100 text-sm">
                {r.pagespeed.fixes.map((f) => (
                  <li key={f.title} className="flex justify-between gap-3 py-1.5">
                    <span className="text-slate-700">{f.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">ca. {(f.savingsMs / 1000).toFixed(1)} sek.</span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Section>
      )}

      <Section title="AI-tjenesternes adgang" sub={blocked.length ? `${blocked.length} lukket ude i robots.txt.` : "Alle må læse siden."}>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {r.site.aiBots.map((b) => (
            <div key={b.bot} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <span className="min-w-0"><span className="font-medium text-slate-900">{b.bot}</span> <span className="text-slate-500">{b.who}</span></span>
              <span className={`shrink-0 text-xs font-semibold ${b.allowed ? "text-emerald-700" : "text-rose-700"}`}>{b.allowed ? "Må læse" : "Lukket ude"}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-500">
          llms.txt: {r.site.llms.found ? "ja" : "nej"}. Sitemap: {r.site.sitemap.found ? `${r.site.sitemap.urls} adresser` : "ikke fundet"}. Strukturerede data: {[...new Set(r.pages.flatMap((p) => p.schema))].join(", ") || "ingen"}.
        </p>
      </Section>

      <Section title={`Fund (${r.issues.length})`}>
        {r.issues.length ? (
          <ul className="divide-y divide-slate-100">
            {r.issues.map((i) => (
              <li key={i.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SEV[i.severity]}`}>{SEVERITY_NAMES[i.severity]}</span>
                  <span className="text-xs text-slate-500">{AREA_NAMES[i.area]}</span>
                </div>
                <div className="mt-1 font-medium text-slate-900">{i.title}</div>
                <p className="mt-0.5 text-sm text-slate-600">{i.detail}</p>
                {i.pages.length > 0 && <p className="mt-1 break-words text-xs text-slate-500">{i.pages.slice(0, 8).map(pathOf).join(", ")}{i.pages.length > 8 ? ` og ${i.pages.length - 8} flere` : ""}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Ingen fund.</p>
        )}
      </Section>

      <Section title={`Sider læst (${r.pages.length})`}>
        <ul className="divide-y divide-slate-100 text-sm">
          {r.pages.map((p) => (
            <li key={p.url} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate font-medium text-slate-900 hover:underline">{pathOf(p.url)}</a>
                <div className="truncate text-xs text-slate-500">{p.title || "(ingen titel)"}</div>
              </div>
              {p.kind && p.kind !== "page" && <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600 sm:inline">{{ product: "Produkt", category: "Kategori", cart: "Kurv" }[p.kind]}</span>}
              <span className="shrink-0 text-xs tabular-nums text-slate-500">{p.words} ord</span>
              {p.status !== 200 && <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">{p.status || "fejl"}</span>}
            </li>
          ))}
        </ul>
      </Section>

      {deepState(a) === "DONE" && a.deep ? <DeepReport r={r} d={a.deep as unknown as DeepResult} /> : null}
      {extendedState(a) === "DONE" && a.extended ? <ExtendedReport x={a.extended as unknown as ExtendedResult} team /> : null}
    </div>
  );
}
