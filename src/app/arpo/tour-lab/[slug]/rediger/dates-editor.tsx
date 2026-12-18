"use client";

import { useMemo, useState } from "react";
import type { TourConfig, TourDate } from "../../tours/types";
import { buttonLabels, dateText, isOver, weekdayProblems } from "../../tours/dates";
import { Field, Group, input } from "./ui";

/*
 * Datoer: the tour's dates in one place (TourConfig.dates). Texts say {dato:id}, {dag:id} or {ugedag:id}, so next
 * year only the date here is changed; buttons tied to a date disappear the day after it is over; and a weekday that
 * doesn't fit its date anywhere in the texts is flagged ("onsdag 27. maj" when 27. maj is a torsdag).
 */

type Edit = (fn: (draft: TourConfig) => void) => void;

const small = "px-1 text-[12px] leading-snug text-[#8e8e93]";
const linkBtn = "text-[13px] font-medium text-[#0071e3] disabled:opacity-50";
const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 30);

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="rounded-md bg-[#f2f2f7] px-1.5 py-0.5 font-mono text-[12px] text-[#1d1d1f] hover:bg-[#e5e5ea]"
      title="Kopiér"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? "Kopieret" : text}
    </button>
  );
}

export function DatesEditor({ config, edit }: { config: TourConfig; edit: Edit }) {
  const dates = config.dates ?? [];
  const labels = useMemo(() => buttonLabels(config), [config]);
  const problems = useMemo(() => weekdayProblems(config), [config]);
  const set = (i: number, fn: (d: TourDate) => void) =>
    edit((c) => {
      const d = c.dates?.[i];
      if (d) fn(d);
    });

  return (
    <>
      {problems.length > 0 && (
        <div className="rounded-2xl bg-[#fff4e5] px-4 py-3 text-[14px] leading-snug text-[#8a4b00]">
          <b>Ugedag passer ikke med datoen</b>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {problems.map((p) => (
              <li key={p.text + p.date}>
                &quot;{p.text}&quot; - {p.date} er en {p.actual}, ikke {p.said}.
              </li>
            ))}
          </ul>
        </div>
      )}

      <Group title="Datoer">
        <p className={small}>
          Skriv datoerne ét sted, så skal de kun rettes her næste år. I teksterne skriver I fx {"{dato:indskrivning}"}, så står datoen der. Knapper kan forsvinde af sig selv, dagen efter datoen er gået.
        </p>
        {dates.length === 0 && <p className={small}>Ingen datoer endnu.</p>}
        {dates.map((d, i) => {
          const over = isOver(d);
          return (
            <div key={i} className="space-y-3 rounded-xl border border-[#e5e5ea] p-3">
              <div className="flex items-center justify-between gap-2">
                <b className="text-[15px] text-[#1d1d1f]">{d.name || "Ny dato"}</b>
                <button type="button" className="text-[13px] text-[#ff3b30]" onClick={() => edit((c) => void c.dates?.splice(i, 1))}>
                  Fjern
                </button>
              </div>
              <Field title="Hvad er det?">
                <input
                  className={input}
                  value={d.name}
                  placeholder="Fx Skoleindskrivning"
                  onChange={(e) =>
                    set(i, (x) => {
                      const wasAuto = !x.id || x.id === slugOf(x.name);
                      x.name = e.target.value;
                      if (wasAuto) x.id = slugOf(e.target.value) || x.id;
                    })
                  }
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field title="Dato">
                  <input type="date" className={input} value={d.date} onChange={(e) => set(i, (x) => void (x.date = e.target.value))} />
                </Field>
                <Field title="Til og med (hvis en periode)">
                  <input type="date" className={input} value={d.end ?? ""} min={d.date || undefined} onChange={(e) => set(i, (x) => void (x.end = e.target.value || undefined))} />
                </Field>
              </div>
              {d.date && (
                <p className={small}>
                  Står i touren som &quot;{dateText(d)}&quot;{over ? " - datoen er gået." : "."}
                </p>
              )}
              <Field title="Kort navn i teksterne" hint="Små bogstaver, tal og bindestreg.">
                <input className={input} value={d.id} onChange={(e) => set(i, (x) => void (x.id = slugOf(e.target.value)))} />
              </Field>
              {d.id && (
                <div className="flex flex-wrap items-center gap-1.5 px-1 text-[12px] text-[#8e8e93]">
                  Skriv i teksterne: <Copy text={`{dato:${d.id}}`} /> <Copy text={`{dag:${d.id}}`} /> <Copy text={`{ugedag:${d.id}}`} />
                </div>
              )}
              <Field title="Knapper der forsvinder, når datoen er gået" hint="Dagen efter datoen (eller periodens sidste dag) fjernes knapperne, fliserne og menupunkterne med disse navne.">
                {labels.length === 0 ? (
                  <p className={small}>Touren har ingen knapper endnu.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {[...new Set([...labels, ...(d.buttons ?? [])])].map((l) => {
                      const on = d.buttons?.includes(l) ?? false;
                      return (
                        <button
                          key={l}
                          type="button"
                          onClick={() =>
                            set(i, (x) => {
                              const b = new Set(x.buttons ?? []);
                              if (on) b.delete(l);
                              else b.add(l);
                              x.buttons = b.size ? [...b] : undefined;
                            })
                          }
                          className={`rounded-full px-3 py-1 text-[13px] ${on ? "bg-[#0071e3] text-white" : "bg-[#f2f2f7] text-[#1d1d1f] hover:bg-[#e5e5ea]"}`}
                        >
                          {l}
                        </button>
                      );
                    })}
                  </div>
                )}
              </Field>
            </div>
          );
        })}
        <button
          type="button"
          className={linkBtn}
          onClick={() =>
            edit((c) => {
              c.dates = [...(c.dates ?? []), { id: "", name: "", date: "" }];
            })
          }
        >
          + Tilføj en dato
        </button>
      </Group>
    </>
  );
}
