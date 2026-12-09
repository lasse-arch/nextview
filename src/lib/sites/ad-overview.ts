/*
 * Annoncer → Overblik (Arpo) and "Jeres annoncer" (/kunde): the numbers of the ads Arpo made in Meta, worked out from
 * SiteAdDay (Meta's numbers per ad per day) and SiteLead (Arpo's own henvendelser, by the campaign's utm_campaign).
 * Pure - no database, no secrets - so the page can switch period and campaign without asking the server again.
 *
 * Henvendelser at the top and in the chart are Arpo's own (real people who wrote or asked to be called). Per ad only
 * Meta knows which ad brought them (its pixel), so the table's column is Meta's count. The verdict compares an ad's
 * price per henvendelse with the customer's own other ads, never a guess, and only after 7 days and 300 kr.
 * Arpo never switches anything on or off by itself: it suggests, the team decides.
 */

export type OverviewAd = { id: string; campaignId: string; name: string; status: string };
export type OverviewDay = { ad: string; day: string; spend: number; impressions: number; clicks: number; leads: number };
export type OverviewLead = { day: string; tag: string };
export type OverviewCampaign = { id: string; name: string; tag: string; daily: number; start: string; end: string; max: number; status: string };
export type OverviewData = { today: string; ads: OverviewAd[]; days: OverviewDay[]; leads: OverviewLead[]; campaigns: OverviewCampaign[]; fetchedAt: string | null };

export type Grade = "god" | "middel" | "daarlig" | "tidligt";
export type AdRow = { id: string; name: string; campaign: string; status: string; spend: number; clicks: number; leads: number; cpl: number | null; grade: Grade; note: string };
export type Overview = {
  spend: number;
  spendPrev: number;
  clicks: number;
  clicksPrev: number;
  leads: number;
  leadsPrev: number;
  cpl: number | null;
  cplPrev: number | null;
  series: { day: string; spend: number; clicks: number; leads: number }[];
  rows: AdRow[];
};

export const MIN_DAYS = 7;
export const MIN_SPEND = 300;
const VERDICT_DAYS = 90;

export const kr = (n: number) => `${Math.round(n).toLocaleString("da-DK")} kr.`;

const shift = (day: string, n: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

/** Running, planned, paused - in words the team and the customer both read. */
export function statusText(status: string): { text: string; tone: "run" | "plan" | "pause" | "bad" } {
  if (status === "ACTIVE") return { text: "Kører", tone: "run" };
  if (status === "PLANNED") return { text: "Planlagt", tone: "plan" };
  if (status === "PENDING_REVIEW" || status === "IN_PROCESS" || status === "PREAPPROVED") return { text: "Til godkendelse hos Meta", tone: "plan" };
  if (status === "DISAPPROVED" || status === "WITH_ISSUES") return { text: "Afvist af Meta", tone: "bad" };
  if (status === "DELETED" || status === "ARCHIVED") return { text: "Slettet", tone: "pause" };
  return { text: "Pauset", tone: "pause" };
}

/**
 * The overview for the last `range` days up to `today` (and the same number of days before, for the arrows), for one
 * campaign or all ("").
 */
export function overviewOf(d: OverviewData, range: number, campaign: string): Overview {
  const camps = d.campaigns.filter((c) => !campaign || c.id === campaign);
  const campOf = new Map(d.ads.map((a) => [a.id, a.campaignId]));
  const keep = new Set(camps.map((c) => c.id));
  const days = d.days.filter((x) => keep.has(campOf.get(x.ad) ?? ""));
  const tags = new Set(camps.map((c) => c.tag).filter(Boolean));
  const leads = d.leads.filter((l) => tags.has(l.tag));

  const from = shift(d.today, -(range - 1));
  const prevFrom = shift(from, -range);
  const inNow = (day: string) => day >= from && day <= d.today;
  const inPrev = (day: string) => day >= prevFrom && day < from;
  const sum = (xs: OverviewDay[], k: "spend" | "clicks") => xs.reduce((n, x) => n + x[k], 0);

  const now = days.filter((x) => inNow(x.day));
  const prev = days.filter((x) => inPrev(x.day));
  const spend = sum(now, "spend");
  const spendPrev = sum(prev, "spend");
  const leadsNow = leads.filter((l) => inNow(l.day)).length;
  const leadsPrev = leads.filter((l) => inPrev(l.day)).length;

  const series: Overview["series"] = [];
  for (let i = 0; i < range; i++) {
    const day = shift(from, i);
    const on = now.filter((x) => x.day === day);
    series.push({ day, spend: sum(on, "spend"), clicks: sum(on, "clicks"), leads: leads.filter((l) => l.day === day).length });
  }

  // The verdict: each ad's last 90 days against the customer's other ads (all campaigns, so one campaign alone can be judged too).
  const vFrom = shift(d.today, -(VERDICT_DAYS - 1));
  const stats = new Map<string, { spend: number; clicks: number; impressions: number; leads: number; first: string }>();
  for (const x of d.days) {
    if (x.day < vFrom || x.day > d.today) continue;
    const s = stats.get(x.ad) ?? { spend: 0, clicks: 0, impressions: 0, leads: 0, first: "" };
    s.spend += x.spend;
    s.clicks += x.clicks;
    s.impressions += x.impressions;
    s.leads += x.leads;
    if (x.spend > 0 && (s.first === "" || x.day < s.first)) s.first = x.day;
    stats.set(x.ad, s);
  }
  const age = (first: string) => Math.round((new Date(`${d.today}T00:00:00Z`).getTime() - new Date(`${first}T00:00:00Z`).getTime()) / 86_400_000) + 1;
  const judged = [...stats.entries()].filter(([, s]) => s.first && s.spend >= MIN_SPEND && age(s.first) >= MIN_DAYS);
  const ctr = (s: { clicks: number; impressions: number }) => (s.impressions ? s.clicks / s.impressions : 0);

  const rows: AdRow[] = d.ads
    .filter((a) => keep.has(a.campaignId))
    .map((a) => {
      const mine = now.filter((x) => x.ad === a.id);
      const r = { spend: sum(mine, "spend"), clicks: sum(mine, "clicks"), leads: mine.reduce((n, x) => n + x.leads, 0) };
      const s = stats.get(a.id);
      let grade: Grade = "tidligt";
      let note = "";
      if (!s || !judged.some(([id]) => id === a.id)) {
        note = s?.first ? `Vurderes efter ${MIN_DAYS} dage og ${kr(MIN_SPEND)} (nu ${Math.min(age(s.first), MIN_DAYS)} dage og ${kr(s.spend)}).` : `Vurderes efter ${MIN_DAYS} dage og ${kr(MIN_SPEND)}.`;
      } else {
        const others = judged.filter(([id, o]) => id !== a.id && o.leads > 0);
        const ref = median(others.map(([, o]) => o.spend / o.leads));
        const cpl = s.leads ? s.spend / s.leads : Infinity;
        if (ref === null) {
          grade = s.leads ? "middel" : "daarlig";
          note = s.leads ? "Ingen andre annoncer at sammenligne med endnu." : `Ingen henvendelser efter ${kr(s.spend)}.`;
        } else if (cpl <= ref * 0.8) {
          grade = "god";
          const best = others.every(([, o]) => o.spend / o.leads >= cpl);
          note = best ? "Billigste henvendelser. Flyt gerne budget hertil." : `Billigere end de andre (${kr(ref)} pr. henvendelse).`;
        } else if (cpl >= ref * 1.5) {
          grade = "daarlig";
          note = s.leads ? `${(cpl / ref).toLocaleString("da-DK", { maximumFractionDigits: 1 })} gange så dyr som de andre. Overvej at sætte den på pause.` : `Ingen henvendelser efter ${kr(s.spend)}. De andre koster ${kr(ref)} pr. stk.`;
        } else {
          grade = "middel";
          const clicky = ctr(s) > (median(others.map(([, o]) => ctr(o))) ?? Infinity);
          note = clicky ? "Mange klik, få skriver. Tjek landingssiden." : "Tæt på de andre.";
        }
      }
      return { id: a.id, name: a.name, campaign: d.campaigns.find((c) => c.id === a.campaignId)?.name ?? "", status: a.status, ...r, cpl: r.leads ? r.spend / r.leads : null, grade, note };
    })
    .sort((x, y) => y.spend - x.spend);

  return {
    spend,
    spendPrev,
    clicks: sum(now, "clicks"),
    clicksPrev: sum(prev, "clicks"),
    leads: leadsNow,
    leadsPrev,
    cpl: leadsNow ? spend / leadsNow : null,
    cplPrev: leadsPrev ? spendPrev / leadsPrev : null,
    series,
    rows,
  };
}
