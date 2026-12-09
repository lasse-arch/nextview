import "server-only";

/*
 * Meta's Marketing API (Facebook and Instagram ads), called with the system user's token from the
 * environment (META_SYSTEM_USER_TOKEN, set in Vercel - never in code, the database or a log).
 * Everything Arpo creates is created PAUSED: nothing spends money until someone turns it on in Ads Manager.
 */

const GRAPH = "https://graph.facebook.com/v23.0";
const ID = /^\d{5,25}$/;

export const metaConfigured = () => Boolean(process.env.META_SYSTEM_USER_TOKEN?.trim());

type GraphError = { error?: { message?: string; error_user_title?: string; error_user_msg?: string; code?: number } };

/** Meta's own words for what went wrong (never the token: it is only ever in the Authorization header). */
function errorOf(body: GraphError, status: number): string {
  const e = body.error;
  const text = e?.error_user_msg || e?.message || `Meta svarede ${status}.`;
  if (e?.code === 190) return "Meta-tokenet virker ikke (udløbet eller tilbagekaldt). Lav et nyt til systembrugeren og læg det i Vercel.";
  if (e?.code === 200 || e?.code === 10) return `Systembrugeren mangler adgang: ${text}`.slice(0, 400);
  return text.replace(/access_token=[^&\s]+/g, "access_token=…").slice(0, 400);
}

async function graph<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const token = process.env.META_SYSTEM_USER_TOKEN?.trim();
  if (!token) return { ok: false, error: "Meta er ikke forbundet endnu (META_SYSTEM_USER_TOKEN mangler i Vercel)." };
  const qs = new URLSearchParams(params);
  const url = method === "GET" ? `${GRAPH}${path}?${qs}` : `${GRAPH}${path}`;
  try {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
      body: method === "POST" ? qs.toString() : undefined,
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const body = (await res.json().catch(() => ({}))) as T & GraphError;
    if (!res.ok || body.error) return { ok: false, error: errorOf(body, res.status) };
    return { ok: true, data: body };
  } catch {
    return { ok: false, error: "Kunne ikke få fat i Meta. Prøv igen om lidt." };
  }
}

export type MetaAccount = { name: string; currency: string; active: boolean };

/** The ad account as the system user sees it: proves the token and the access work. */
export async function metaAccount(account: string): Promise<{ ok: true; account: MetaAccount } | { ok: false; error: string }> {
  if (!ID.test(account)) return { ok: false, error: "Skriv annoncekontoens id (tallene efter act_)." };
  const r = await graph<{ name?: string; currency?: string; account_status?: number }>("GET", `/act_${account}`, { fields: "name,currency,account_status" });
  if (!r.ok) return r;
  return { ok: true, account: { name: String(r.data.name ?? "").slice(0, 120), currency: String(r.data.currency ?? "").slice(0, 8), active: r.data.account_status === 1 } };
}

export type MetaAdInput = {
  account: string;
  page: string;
  name: string;
  /** Whole kroner a day. */
  daily: number;
  /** yyyy-mm-dd, or "" to start when it is turned on. */
  start: string;
  link: string;
  headline: string;
  text: string;
  /** Who the ads are for and who pays (the EU's rules for ads, DSA). */
  beneficiary: string;
};
export type MetaCreated = { campaign: string; adset: string; ad: string };

/**
 * A traffic campaign with one ad set (Denmark, Meta's own audience finding) and, when a Facebook page is set,
 * one link ad - all paused. `done` is what an earlier try already created: the steps it has are skipped.
 */
export async function createMetaPaused(x: MetaAdInput, done: MetaCreated): Promise<{ ok: true; ids: MetaCreated } | { ok: false; error: string; ids: MetaCreated }> {
  const ids = { ...done };
  const acc = await metaAccount(x.account);
  if (!acc.ok) return { ...acc, ids };
  if (acc.account.currency !== "DKK") return { ok: false, error: `Annoncekontoen er i ${acc.account.currency || "en anden valuta"}, ikke kroner.`, ids };
  const name = x.name.slice(0, 200) || "Kampagne fra Arpo";

  if (!ids.campaign) {
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/campaigns`, {
      name,
      objective: "OUTCOME_TRAFFIC",
      status: "PAUSED",
      special_ad_categories: "[]",
      is_adset_budget_sharing_enabled: "false",
    });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden kampagne-id.", ids };
    ids.campaign = String(r.data.id);
  }

  if (!ids.adset) {
    const start = /^\d{4}-\d{2}-\d{2}$/.test(x.start) && new Date(`${x.start}T08:00:00Z`).getTime() > Date.now() ? { start_time: `${x.start}T08:00:00+0100` } : ({} as Record<string, string>);
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/adsets`, {
      name: `${name} - Danmark`,
      campaign_id: ids.campaign,
      daily_budget: String(Math.round(x.daily * 100)),
      billing_event: "IMPRESSIONS",
      optimization_goal: "LINK_CLICKS",
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      destination_type: "WEBSITE",
      targeting: JSON.stringify({ geo_locations: { countries: ["DK"] }, targeting_automation: { advantage_audience: 1 } }),
      dsa_beneficiary: x.beneficiary.slice(0, 100),
      dsa_payor: x.beneficiary.slice(0, 100),
      status: "PAUSED",
      ...start,
    });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden id på annoncesættet.", ids };
    ids.adset = String(r.data.id);
  }

  if (!ids.ad && ID.test(x.page)) {
    const c = await graph<{ id?: string }>("POST", `/act_${x.account}/adcreatives`, {
      name: `${name} - annonce`,
      object_story_spec: JSON.stringify({
        page_id: x.page,
        link_data: { link: x.link, message: x.text.slice(0, 2000), name: x.headline.slice(0, 255), call_to_action: { type: "LEARN_MORE", value: { link: x.link } } },
      }),
    });
    if (!c.ok) return { ...c, ids };
    if (!ID.test(String(c.data.id))) return { ok: false, error: "Meta svarede uden id på annoncen.", ids };
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/ads`, {
      name: `${name} - annonce`,
      adset_id: ids.adset,
      creative: JSON.stringify({ creative_id: String(c.data.id) }),
      status: "PAUSED",
    });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden id på annoncen.", ids };
    ids.ad = String(r.data.id);
  }
  return { ok: true, ids };
}
