import Link from "next/link";
import { redirect } from "next/navigation";
import { guardSiteAdmin } from "@/lib/sites/access";
import { RULES, RED_PHRASES, WEAK_PHRASES } from "@/lib/sites/distinct";
import { MANUAL_CHECKS } from "@/lib/sites/strategy";
import { STAGES } from "@/lib/sites/flow";

export const metadata = { title: "Drejebog mod AI-look" };

/*
 * The Website-builder's playbook: how we keep our sites from looking like
 * every other AI-made site. The rules are the ones the særpræg check runs
 * (lib/sites/distinct.ts RULES), so the page and the check never disagree;
 * site-engine/DESIGN-PLAYBOOK.md has the thinking behind them. Admins only.
 */

const PRINCIPLES: [string, string][] = [
  ["Strategi før design", "Vi starter med, hvad siden skal opnå, hvem den er til, og den ene handling, en besøgende skal tage. Først derefter struktur, design og tekst."],
  ["Byttetesten", "Kan en konkurrent sætte sit navn på forsiden, uden at andet skal ændres, er siden generisk. Hver side skal have noget, kun denne kunde har: deres sted, folk, tal og ord."],
  ["Rigtige ting slår flotte ting", "Ét ægte billede af stedet slår ti stockfotos. Et konkret tal slår et løfte. Kundens egne ord slår en brochuretekst."],
  ["Bevidste valg", "Mindst to designretninger, der er tydeligt forskellige, og én ting i designet, der er modig. Aldrig standardfarver eller standardskrift, fordi det var nemmest."],
  ["Skriv som kunden taler", "Korte, konkrete sætninger. Ingen floskler, ingen lange tankestreger, ingen tre tillægsord i rytme. Knapper siger, hvad der sker."],
  ["Mennesket har sidste ord", "Maskinen finder floskler og mønstre. Kun et menneske kan se, om siden er kundens - derfor de menneskelige tjek før udgivelse."],
];

export default async function PlaybookPage() {
  if (!(await guardSiteAdmin())) redirect("/arpo");
  const areas = [...new Set(RULES.map((r) => r.area))];
  return (
    <div className="mx-auto max-w-3xl space-y-8 pb-12">
      <div>
        <Link href="/arpo/hjemmesider" className="text-sm text-slate-500 hover:text-slate-900">
          ← Hjemmesider
        </Link>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-slate-900">Drejebog mod AI-look</h1>
        <p className="mt-1 text-sm text-slate-600">Sådan sikrer vi, at vores hjemmesider ikke ligner alle andre AI-sider. Reglerne herunder er de samme, som særpræg-tjekket i Website-builderen kører på hver side: røde stopper udgivelsen, gule er advarsler, vi tager stilling til.</p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Principperne</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {PRINCIPLES.map(([t, d]) => (
            <div key={t} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="font-medium text-slate-900">{t}</div>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Flowet</h2>
        <ol className="grid gap-2 sm:grid-cols-3">
          {STAGES.map(([, name], i) => (
            <li key={name} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">{i + 1}</span>
              {name}
            </li>
          ))}
        </ol>
        <p className="text-sm text-slate-600">Hvert trin er færdigt, når dets betingelser er opfyldt, så listen over hjemmesider viser, hvor hver side er. Alt gemmes automatisk undervejs.</p>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Reglerne</h2>
        {areas.map((area) => (
          <div key={area} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700">{area}</div>
            <ul className="divide-y divide-slate-100">
              {RULES.filter((r) => r.area === area).map((r) => (
                <li key={r.id} className="flex gap-3 px-4 py-3">
                  <span className={`mt-1.5 h-2.5 w-2.5 flex-none rounded-full ${r.level === "red" ? "bg-rose-500" : "bg-amber-400"}`} title={r.level === "red" ? "Stopper udgivelsen" : "Advarsel"} />
                  <div>
                    <div className="font-medium text-slate-900">{r.title}</div>
                    <p className="text-sm text-slate-600">{r.why}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">De menneskelige tjek</h2>
        <ul className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          {MANUAL_CHECKS.map(([k, t]) => (
            <li key={k} className="flex gap-2">
              <span aria-hidden>☐</span>
              {t}
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Ordlisterne</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm font-semibold text-rose-700">Floskler (stopper udgivelsen)</div>
            <p className="mt-2 text-sm text-slate-600">{RED_PHRASES.join(", ")}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="text-sm font-semibold text-amber-700">Tomme vendinger (advarsel)</div>
            <p className="mt-2 text-sm text-slate-600">{WEAK_PHRASES.join(", ")}</p>
          </div>
        </div>
        <p className="text-sm text-slate-500">Dertil kundens egne fravalgte ord fra strategien, der også stopper udgivelsen.</p>
      </section>
    </div>
  );
}
