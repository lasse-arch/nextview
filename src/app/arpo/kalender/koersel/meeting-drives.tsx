import { meetingDrives } from "@/lib/meeting-drives";

export const MEETING_DRIVES_NOTE =
  "Anslået ud fra de fysiske møder booket i Arpo (ikke online, ikke aflyste), hvor personen sendte invitationen. Hvert møde regnes som tur-retur fra kontoret til kundens postnummer: luftlinjen gange 1,3. Kroner til årets høje sats. Det er et overblik - det er de godkendte ture i kørselsregnskabet, der udbetales.";

const MONTH = ["januar", "februar", "marts", "april", "maj", "juni", "juli", "august", "september", "oktober", "november", "december"];
const kr = (n: number) => `${n.toLocaleString("da-DK")} kr.`;

/** The month-by-month list of a seller's estimated driving to meetings. The page using it has checked for an admin. */
export async function MeetingDrives({ userId, months = 6 }: { userId: string; months?: number }) {
  const list = await meetingDrives(userId, months);
  if (!list.some((m) => m.meetings.length)) return <p className="text-sm text-slate-500">Ingen fysiske møder booket i Arpo de seneste {months} måneder.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {list.map((m) => (
        <li key={m.ym} className="py-2">
          <details>
            <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span className="font-medium text-slate-900 capitalize">
                {MONTH[Number(m.ym.slice(5)) - 1]} {m.ym.slice(0, 4)}
              </span>
              <span className="text-slate-600">
                {m.meetings.length} {m.meetings.length === 1 ? "møde" : "møder"}, ca. {m.km.toLocaleString("da-DK")} km, ca. {kr(m.kr)}
                <span className="text-slate-400"> (registreret: {m.registeredKm.toLocaleString("da-DK")} km)</span>
              </span>
            </summary>
            {m.meetings.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {m.meetings.map((x, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span>
                      {x.date.split("-").reverse().join(".")} {x.company}
                      {x.town ? `, ${x.town}` : ""}
                      {x.followUp ? <span className="text-slate-400"> (opfølgning)</span> : null}
                    </span>
                    <span className="whitespace-nowrap">{x.km == null ? "kan ikke placeres" : `${x.km.toLocaleString("da-DK")} km`}</span>
                  </li>
                ))}
              </ul>
            )}
            {m.noPlace > 0 && <p className="mt-1 text-xs text-amber-700">{m.noPlace} møde{m.noPlace === 1 ? "" : "r"} uden postnummer i adressen er ikke regnet med.</p>}
          </details>
        </li>
      ))}
    </ul>
  );
}
