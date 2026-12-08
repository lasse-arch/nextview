import type { UptimeView } from "@/lib/sites/uptime";
import { Group } from "./ui";

/*
 * "Oppetid" under Udgivelse: whether the published site answers now, its uptime the last 30 days and the times it
 * was down (lib/sites/uptime.ts, checked every 10 minutes; the bell rings when it goes down and comes back).
 */

const when = (iso: string) => new Date(iso).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const mins = (a: string, b: string | null) => Math.max(1, Math.round(((b ? new Date(b).getTime() : Date.now()) - new Date(a).getTime()) / 60_000));
const host = (url: string) => url.replace(/^https:\/\//, "").replace(/\/$/, "");

export function UptimePanel({ uptime }: { uptime: UptimeView }) {
  const { targets, pct, outages } = uptime;
  return (
    <Group title="Oppetid" hint="Siden tjekkes hvert 10. minut, både på Cloudflare-adressen og på kundens domæne, når det peger på siden. Svarer den ikke to gange i træk, ringer klokken, og den ringer igen, når siden er oppe.">
      {!targets.length ? (
        <p className="text-[13px] text-[#8e8e93]">Ikke tjekket endnu. Første tjek kommer inden for 10 minutter efter udgivelsen.</p>
      ) : (
        <ul className="space-y-1 text-[14px]">
          {targets.map((t) => (
            <li key={t.url} className="flex items-center gap-2">
              <span className={`h-2 w-2 flex-none rounded-full ${t.up === false ? "bg-[#ff3b30]" : "bg-[#34c759]"}`} aria-hidden />
              <span className="min-w-0 truncate">{host(t.url)}</span>
              <span className="ml-auto flex-none text-[12px] text-[#8e8e93]">
                {t.up === false ? "Nede" : "Oppe"}
                {t.ms != null && t.up !== false ? `, ${t.ms} ms` : ""}
                {t.checkedAt ? `, ${when(t.checkedAt)}` : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {pct != null && (
        <p className="text-[13px] text-[#3a3a3c]">
          Oppe {pct >= 99.995 ? "100" : pct.toLocaleString("da-DK", { maximumFractionDigits: 2 })} % af tiden de sidste 30 dage{outages.length ? `, nede ${outages.length} ${outages.length === 1 ? "gang" : "gange"}.` : "."}
        </p>
      )}
      {outages.length > 0 && (
        <ul className="divide-y divide-black/[.05] text-[13px]">
          {outages.map((o) => (
            <li key={o.url + o.startedAt} className="py-1.5">
              <span className="font-medium">{when(o.startedAt)}:</span>{" "}
              <span className="text-[#3a3a3c]">
                {host(o.url)} {o.endedAt ? `var nede i ${mins(o.startedAt, o.endedAt)} min.` : `er nede nu, i ${mins(o.startedAt, null)} min.`}
              </span>{" "}
              <span className="text-[#8e8e93]">({o.reason})</span>
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}
