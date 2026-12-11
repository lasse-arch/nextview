import type { TourEmbed } from "@/lib/tour-embeds";

/*
 * "Her er touren vist": each site showing the tour, with its pages folded in
 * under it when there are several (their addresses come with the embed
 * code's referrerpolicy), when a visitor last opened it there and how many
 * did in 90 days. The
 * addresses come from visitors' browsers - shown as text and opened as a
 * plain link only when they're web addresses.
 */

type Words = { tight: (where: string) => string; above: string; below: string; both: string; empty: string; counts: (seen: number, used: number) => string; seen: (when: string) => string; today: string; yesterday: string; daysAgo: (n: number) => string; note: string; pages: (n: number) => string; hidePages: string; front: string; unknownPage: string };

export const EMBED_WORDS: Record<"da" | "en", Words> = {
  da: {
    tight: (where) => `Touren sidder helt op ad det, der står ${where} den. Giv den lidt luft - fx 40 px - så den ser ud som en del af siden. Den nye kode fra "Koder til hjemmesiden" har luften med.`,
    above: "over",
    below: "under",
    both: "over og under",
    empty: "Vi har ikke set touren vist på en anden side endnu. Når den er sat ind på jeres hjemmeside, og nogen åbner den dér, kommer siden her.",
    counts: (seen, used) => `${seen} så touren, ${used} brugte den (90 dage)`,
    note: "\"Så touren\": mindst halvdelen af touren var på skærmen i et sekund - ikke bare loadet nederst på siden. \"Brugte den\": trykkede, trak eller scrollede i touren.",
    seen: (w) => `senest ${w}`,
    today: "i dag",
    yesterday: "i går",
    daysAgo: (n) => `for ${n} dage siden`,
    pages: (n) => `Vist på ${n} sider`,
    hidePages: "Skjul siderne",
    front: "Forsiden",
    unknownPage: "Ukendt underside",
  },
  en: {
    tight: (where) => `The tour sits right up against what's ${where} it. Give it a little room - e.g. 40 px - so it looks like part of the page. The new code from "Codes for the website" has the room built in.`,
    above: "above",
    below: "below",
    both: "above and below",
    empty: "We haven't seen the tour on another page yet. Once it's on your website and someone opens it there, the page shows up here.",
    counts: (seen, used) => `${seen} saw the tour, ${used} used it (90 days)`,
    note: "\"Saw the tour\": at least half of it was on the screen for a second - not just loaded further down the page. \"Used it\": tapped, dragged or scrolled in the tour.",
    seen: (w) => `last ${w}`,
    today: "today",
    yesterday: "yesterday",
    daysAgo: (n) => `${n} days ago`,
    pages: (n) => `Shown on ${n} pages`,
    hidePages: "Hide the pages",
    front: "Front page",
    unknownPage: "Unknown page",
  },
};

type Group = { host: string; pages: TourEmbed[]; seen: number; used: number; daysAgo: number };

/** One line per site, its pages folded in under it - a customer can have the tour on many pages of the same site. */
function bySite(embeds: TourEmbed[]): Group[] {
  const groups = new Map<string, Group>();
  for (const e of embeds) {
    const g = groups.get(e.host) ?? { host: e.host, pages: [], seen: 0, used: 0, daysAgo: e.daysAgo };
    g.pages.push(e);
    g.seen += e.seen;
    g.used += e.used;
    g.daysAgo = Math.min(g.daysAgo, e.daysAgo);
    groups.set(e.host, g);
  }
  for (const g of groups.values()) g.pages.sort((a, b) => b.seen - a.seen || a.daysAgo - b.daysAgo);
  return [...groups.values()].sort((a, b) => a.daysAgo - b.daysAgo || b.seen - a.seen);
}

const pathOf = (url: string) => url.replace(/^https?:\/\/[^/]+/, "") || "/";

export function TourEmbedList({ embeds, words }: { embeds: TourEmbed[]; words: Words }) {
  if (!embeds.length) return <p className="text-[13px] leading-snug text-[#8e8e93]">{words.empty}</p>;
  const when = (days: number) => (days <= 0 ? words.today : days === 1 ? words.yesterday : words.daysAgo(days));
  const tip = (e: TourEmbed) =>
    e.tight ? (
      <span className="mt-1 block rounded-lg bg-[#fff8e6] px-2.5 py-1.5 text-[12px] leading-snug text-[#8a5a00]">{words.tight(words.below)}</span>
    ) : null;
  return (
    <>
      <ul className="divide-y divide-black/[.05]">
        {bySite(embeds).map((g) => {
          const one = g.pages.length === 1 ? g.pages[0] : null;
          const path = one?.url ? pathOf(one.url) : null;
          return (
            <li key={g.host} className="flex items-start gap-3 py-2.5">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#34c759]/12 text-[14px] text-[#1d7a35]" aria-hidden>
                ●
              </span>
              <span className="min-w-0 flex-1">
                {one?.url ? (
                  <a href={one.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-[14px] font-semibold text-[#0071e3] hover:underline">
                    {g.host}
                    {path && path !== "/" ? <span className="font-normal text-[#6e6e73]">{path}</span> : null}
                  </a>
                ) : (
                  <span className="block truncate text-[14px] font-semibold">{g.host}</span>
                )}
                <span className="block text-[12px] text-[#8e8e93]">
                  {words.seen(when(g.daysAgo))} · {words.counts(g.seen, g.used)}
                </span>
                {one ? (
                  tip(one)
                ) : (
                  <details className="group mt-1.5">
                    <summary className="cursor-pointer list-none text-[12px] font-medium text-[#0071e3] [&::-webkit-details-marker]:hidden">
                      <span className="group-open:hidden">{words.pages(g.pages.length)} ▾</span>
                      <span className="hidden group-open:inline">{words.hidePages} ▴</span>
                    </summary>
                    <ul className="mt-1.5 space-y-1.5 border-l-2 border-black/[.06] pl-3">
                      {g.pages.map((e) => {
                        const p = e.url ? pathOf(e.url) : null;
                        const name = p === "/" ? words.front : p;
                        return (
                          <li key={e.url ?? "?"} className="min-w-0">
                            {e.url ? (
                              <a href={e.url} target="_blank" rel="noopener noreferrer nofollow" className="block truncate text-[13px] text-[#0071e3] hover:underline">
                                {name}
                              </a>
                            ) : (
                              <span className="block truncate text-[13px]">{words.unknownPage}</span>
                            )}
                            <span className="block text-[12px] text-[#8e8e93]">
                              {words.seen(when(e.daysAgo))} · {words.counts(e.seen, e.used)}
                            </span>
                            {tip(e)}
                          </li>
                        );
                      })}
                    </ul>
                  </details>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="pt-2 text-[12px] leading-snug text-[#8e8e93]">{words.note}</p>
    </>
  );
}
