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
  /** The Instagram account the ad is shown from on Instagram, "" = left to Meta. */
  instagram?: string;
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
        ...(x.instagram && ID.test(x.instagram) ? { instagram_user_id: x.instagram } : {}),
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

/* ---------- Leads campaigns with Advantage+ (Annoncer: idea -> audiences and angles -> Meta) ---------- */

export type MetaLeadAd = { id: string; group: string; headline: string; text: string; media: string };
export type MetaLeadInput = {
  account: string;
  page: string;
  pixel: string;
  name: string;
  /** Whole kroner a day, for the whole campaign (Meta moves it between the audiences itself). */
  daily: number;
  start: string;
  link: string;
  beneficiary: string;
  /** The Instagram account the ads are shown from on Instagram, "" = left to Meta. */
  instagram?: string;
  ads: MetaLeadAd[];
  /** The bytes of one of the site's own pictures (/site/...), as a JPEG. */
  picture: (src: string) => Promise<Buffer | null>;
};
export type MetaLeadIds = { campaign: string; adsets: Record<string, string>; ads: Record<string, string>; media: Record<string, string> };

/** A picture to Meta's image library: its hash. */
async function uploadImage(account: string, bytes: Buffer): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
  const r = await graph<{ images?: Record<string, { hash?: string }> }>("POST", `/act_${account}/adimages`, { bytes: bytes.toString("base64") });
  if (!r.ok) return r;
  const hash = Object.values(r.data.images ?? {})[0]?.hash ?? "";
  return /^[a-f0-9]{16,64}$/.test(hash) ? { ok: true, hash } : { ok: false, error: "Meta svarede uden billedets id." };
}

/** A film to Meta: Meta fetches it from our storage itself (a public Vercel Blob address). */
async function uploadVideo(account: string, url: string, title: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const r = await graph<{ id?: string }>("POST", `/act_${account}/advideos`, { file_url: url, name: title.slice(0, 100) });
  if (!r.ok) return r;
  return ID.test(String(r.data.id)) ? { ok: true, id: String(r.data.id) } : { ok: false, error: "Meta svarede uden filmens id." };
}

/** A film Meta has finished processing, and the picture Meta made for it - or null while it is still working. */
async function videoReady(id: string): Promise<{ ok: true; thumb: string | null } | { ok: false; error: string }> {
  const s = await graph<{ status?: { video_status?: string } }>("GET", `/${id}`, { fields: "status" });
  if (!s.ok) return s;
  const st = s.data.status?.video_status;
  if (st === "error") return { ok: false, error: "Meta kunne ikke bruge filmen. Prøv en anden udgave." };
  if (st !== "ready") return { ok: true, thumb: null };
  const t = await graph<{ data?: { uri?: string; is_preferred?: boolean }[] }>("GET", `/${id}/thumbnails`);
  if (!t.ok) return t;
  const list = t.data.data ?? [];
  const uri = (list.find((x) => x.is_preferred) ?? list[0])?.uri ?? "";
  return { ok: true, thumb: /^https:\/\//.test(uri) ? uri : null };
}

/**
 * A leads campaign: the budget on the campaign, one ad set per audience (Denmark, Advantage+ audience and automatic
 * placements, optimised for the pixel's Lead event - a contact or a booked meeting on the page), and one ad per angle
 * with its picture or film. Everything is created PAUSED. `done` holds what an earlier try created; those steps are
 * skipped, so a film Meta is still processing just means "try again in a minute".
 */
export async function createMetaLeads(x: MetaLeadInput, done: MetaLeadIds): Promise<{ ok: true; ids: MetaLeadIds; waiting: number } | { ok: false; error: string; ids: MetaLeadIds }> {
  const ids: MetaLeadIds = { campaign: done.campaign, adsets: { ...done.adsets }, ads: { ...done.ads }, media: { ...done.media } };
  const acc = await metaAccount(x.account);
  if (!acc.ok) return { ...acc, ids };
  if (acc.account.currency !== "DKK") return { ok: false, error: `Annoncekontoen er i ${acc.account.currency || "en anden valuta"}, ikke kroner.`, ids };
  const name = x.name.slice(0, 200) || "Kampagne fra Arpo";

  if (!ids.campaign) {
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/campaigns`, {
      name,
      objective: "OUTCOME_LEADS",
      status: "PAUSED",
      special_ad_categories: "[]",
      daily_budget: String(Math.round(x.daily * 100)),
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
    });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden kampagne-id.", ids };
    ids.campaign = String(r.data.id);
  }

  const start = /^\d{4}-\d{2}-\d{2}$/.test(x.start) && new Date(`${x.start}T08:00:00Z`).getTime() > Date.now() ? { start_time: `${x.start}T08:00:00+0100` } : ({} as Record<string, string>);
  for (const group of [...new Set(x.ads.map((a) => a.group))]) {
    if (ids.adsets[group]) continue;
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/adsets`, {
      name: `${name} - ${group}`.slice(0, 200),
      campaign_id: ids.campaign,
      billing_event: "IMPRESSIONS",
      optimization_goal: "OFFSITE_CONVERSIONS",
      promoted_object: JSON.stringify({ pixel_id: x.pixel, custom_event_type: "LEAD" }),
      destination_type: "WEBSITE",
      targeting: JSON.stringify({ geo_locations: { countries: ["DK"] }, targeting_automation: { advantage_audience: 1 } }),
      dsa_beneficiary: x.beneficiary.slice(0, 100),
      dsa_payor: x.beneficiary.slice(0, 100),
      status: "PAUSED",
      ...start,
    });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden id på annoncesættet.", ids };
    ids.adsets[group] = String(r.data.id);
  }

  let waiting = 0;
  for (const a of x.ads) {
    if (ids.ads[a.id]) continue;
    const film = a.media.endsWith(".mp4");
    // The media first: uploaded once, then reused by every ad that has it.
    if (a.media && !ids.media[a.media]) {
      if (film) {
        const v = await uploadVideo(x.account, a.media, a.headline);
        if (!v.ok) return { ...v, ids };
        ids.media[a.media] = `v:${v.id}`;
      } else {
        const bytes = await x.picture(a.media);
        if (!bytes) return { ok: false, error: `Billedet til "${a.headline}" kunne ikke læses.`, ids };
        const img = await uploadImage(x.account, bytes);
        if (!img.ok) return { ...img, ids };
        ids.media[a.media] = img.hash;
      }
    }
    const m = a.media ? ids.media[a.media] : "";
    const cta = { type: "LEARN_MORE", value: { link: x.link } };
    const ig = x.instagram && ID.test(x.instagram) ? { instagram_user_id: x.instagram } : {};
    let story: Record<string, unknown>;
    if (m.startsWith("v:")) {
      const ready = await videoReady(m.slice(2));
      if (!ready.ok) return { ...ready, ids };
      if (!ready.thumb) {
        waiting++;
        continue;
      }
      story = { page_id: x.page, ...ig, video_data: { video_id: m.slice(2), image_url: ready.thumb, message: a.text.slice(0, 2000), title: a.headline.slice(0, 255), call_to_action: cta } };
    } else {
      story = { page_id: x.page, ...ig, link_data: { link: x.link, message: a.text.slice(0, 2000), name: a.headline.slice(0, 255), ...(m ? { image_hash: m } : {}), call_to_action: cta } };
    }
    const c = await graph<{ id?: string }>("POST", `/act_${x.account}/adcreatives`, { name: `${name} - ${a.group} - ${a.headline}`.slice(0, 200), object_story_spec: JSON.stringify(story) });
    if (!c.ok) return { ...c, ids };
    if (!ID.test(String(c.data.id))) return { ok: false, error: "Meta svarede uden id på annoncen.", ids };
    const r = await graph<{ id?: string }>("POST", `/act_${x.account}/ads`, { name: `${a.group} - ${a.headline}`.slice(0, 200), adset_id: ids.adsets[a.group], creative: JSON.stringify({ creative_id: String(c.data.id) }), status: "PAUSED" });
    if (!r.ok) return { ...r, ids };
    if (!ID.test(String(r.data.id))) return { ok: false, error: "Meta svarede uden id på annoncen.", ids };
    ids.ads[a.id] = String(r.data.id);
  }
  return { ok: true, ids, waiting };
}

/**
 * Turn a campaign Arpo made on or off. On: its ads and ad sets are switched on first, then the campaign - from then on
 * Meta spends the campaign's budget. Off: only the campaign is paused, which stops all spending at once.
 */
export async function setMetaStatus(ids: { campaign: string; adsets: string[]; ads: string[]; pause?: string[] }, on: boolean): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  if (!ID.test(ids.campaign)) return { ok: false, error: "Kampagnen findes ikke i Meta endnu." };
  if (on) {
    // Ads (and their ad sets) the team left out this time: paused before the campaign goes on, so they never spend.
    for (const id of (ids.pause ?? []).filter((x) => ID.test(x))) {
      const r = await graph("POST", `/${id}`, { status: "PAUSED" });
      if (!r.ok) return r;
    }
    for (const id of [...ids.ads, ...ids.adsets].filter((x) => ID.test(x))) {
      const r = await graph("POST", `/${id}`, { status: "ACTIVE" });
      if (!r.ok) return r;
    }
  }
  const r = await graph("POST", `/${ids.campaign}`, { status: on ? "ACTIVE" : "PAUSED" });
  if (!r.ok) return r;
  const s = await graph<{ effective_status?: string }>("GET", `/${ids.campaign}`, { fields: "effective_status" });
  return { ok: true, status: s.ok ? String(s.data.effective_status ?? "") : on ? "ACTIVE" : "PAUSED" };
}

/** How the campaign stands in Meta right now (it can also be changed in Ads Manager), and what it has spent. */
export async function metaCampaignState(campaign: string): Promise<{ ok: true; status: string; spend: number; leads: number } | { ok: false; error: string }> {
  if (!ID.test(campaign)) return { ok: false, error: "Ingen kampagne." };
  const s = await graph<{ effective_status?: string }>("GET", `/${campaign}`, { fields: "effective_status" });
  if (!s.ok) return s;
  const i = await graph<{ data?: { spend?: string; actions?: { action_type?: string; value?: string }[] }[] }>("GET", `/${campaign}/insights`, { fields: "spend,actions", date_preset: "maximum" });
  const row = i.ok ? i.data.data?.[0] : undefined;
  const leads = Number(row?.actions?.find((a) => a.action_type === "offsite_conversion.fb_pixel_lead" || a.action_type === "lead")?.value ?? 0);
  return { ok: true, status: String(s.data.effective_status ?? ""), spend: Number(row?.spend ?? 0), leads };
}

export type MetaAdDay = { ad: string; name: string; day: string; spend: number; impressions: number; clicks: number; leads: number };

const leadsOf = (actions?: { action_type?: string; value?: string }[]) =>
  Number(actions?.find((a) => a.action_type === "offsite_conversion.fb_pixel_lead" || a.action_type === "lead")?.value ?? 0) || 0;

/**
 * The campaign's numbers per ad per day (Annoncer → Overblik), from `since` to `until` (YYYY-MM-DD, both included).
 * Read only; at most 20 pages, so a broken cursor can't loop.
 */
export async function metaAdDays(campaign: string, since: string, until: string): Promise<{ ok: true; days: MetaAdDay[] } | { ok: false; error: string }> {
  if (!ID.test(campaign) || !/^\d{4}-\d{2}-\d{2}$/.test(since) || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { ok: false, error: "Forkerte oplysninger." };
  type Row = { ad_id?: string; ad_name?: string; date_start?: string; spend?: string; impressions?: string; inline_link_clicks?: string; actions?: { action_type?: string; value?: string }[] };
  const days: MetaAdDay[] = [];
  let after = "";
  for (let page = 0; page < 20; page++) {
    const r = await graph<{ data?: Row[]; paging?: { cursors?: { after?: string }; next?: string } }>("GET", `/${campaign}/insights`, {
      level: "ad",
      time_increment: "1",
      time_range: JSON.stringify({ since, until }),
      fields: "ad_id,ad_name,spend,impressions,inline_link_clicks,actions",
      limit: "500",
      ...(after ? { after } : {}),
    });
    if (!r.ok) return r;
    for (const x of r.data.data ?? []) {
      if (!x.ad_id || !ID.test(x.ad_id) || !/^\d{4}-\d{2}-\d{2}$/.test(x.date_start ?? "")) continue;
      days.push({ ad: x.ad_id, name: String(x.ad_name ?? "").slice(0, 200), day: x.date_start!, spend: Number(x.spend ?? 0) || 0, impressions: Number(x.impressions ?? 0) || 0, clicks: Number(x.inline_link_clicks ?? 0) || 0, leads: leadsOf(x.actions) });
    }
    after = r.data.paging?.next ? String(r.data.paging.cursors?.after ?? "") : "";
    if (!after) break;
  }
  return { ok: true, days };
}

/** The campaign's ads with their names and how each stands (on, paused, in review, rejected). */
export async function metaAdsOf(campaign: string): Promise<{ ok: true; ads: { id: string; name: string; status: string }[] } | { ok: false; error: string }> {
  if (!ID.test(campaign)) return { ok: false, error: "Ingen kampagne." };
  const r = await graph<{ data?: { id?: string; name?: string; effective_status?: string }[] }>("GET", `/${campaign}/ads`, { fields: "id,name,effective_status", limit: "100" });
  if (!r.ok) return r;
  return { ok: true, ads: (r.data.data ?? []).filter((a) => a.id && ID.test(a.id)).map((a) => ({ id: a.id!, name: String(a.name ?? "").slice(0, 200), status: String(a.effective_status ?? "").slice(0, 40) })) };
}

/** Meta's way of saying "no spending limit" on a campaign (its docs: set spend_cap to this to remove it). */
const NO_CAP = "922337203685478";

/**
 * Plan a campaign Arpo made: its ad sets start (and maybe stop) at the given times, the daily budget and a total cap,
 * and then everything that should run is switched on - Meta itself starts spending at `start` and stops at `end`.
 * `start`/`end` are ISO times with offset ("2026-09-01T07:00:00+0200"), `end` "" = runs until paused. Money in kroner;
 * `max` 0 = no total cap. The caller has checked the team member, the amounts and the customer's agreement.
 */
export async function scheduleMeta(
  ids: { campaign: string; adsets: string[]; ads: string[]; pause?: string[] },
  x: { kind: "leads" | "trafik"; start: string; end: string; hadEnd: boolean; daily: number; max: number; hadMax: boolean },
): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  if (!ID.test(ids.campaign)) return { ok: false, error: "Kampagnen findes ikke i Meta endnu." };
  const adsets = ids.adsets.filter((a) => ID.test(a));
  if (!adsets.length) return { ok: false, error: "Kampagnen har ingen annoncesæt i Meta endnu." };
  const daily = String(Math.round(x.daily * 100));
  for (const id of adsets) {
    const r = await graph("POST", `/${id}`, { start_time: x.start, ...(x.end ? { end_time: x.end } : x.hadEnd ? { end_time: "0" } : {}), ...(x.kind === "trafik" ? { daily_budget: daily } : {}) });
    if (!r.ok) return r;
  }
  const c = await graph("POST", `/${ids.campaign}`, { ...(x.kind === "leads" ? { daily_budget: daily } : {}), ...(x.max > 0 ? { spend_cap: String(Math.round(x.max * 100)) } : x.hadMax ? { spend_cap: NO_CAP } : {}) });
  if (!c.ok) return c;
  return setMetaStatus({ ...ids, adsets }, true);
}
