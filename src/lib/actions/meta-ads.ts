"use server";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { guardSiteAdmin } from "@/lib/sites/access";
import { strategyOf, type MetaIds } from "@/lib/sites/strategy";
import { createMetaPaused, metaAccount, metaConfigured, type MetaAccount } from "@/lib/meta-ads";

/** Annoncer → Meta: is the token there, and can it see the site's ad account. */
export async function metaCheck(account: string): Promise<{ ok: true; configured: boolean; account: MetaAccount | null } | { ok: false; error: string }> {
  if (!(await guardSiteAdmin())) return { ok: false, error: "Kun admin." };
  if (!metaConfigured()) return { ok: true, configured: false, account: null };
  const a = String(account ?? "").replace(/^act_/, "");
  if (!a) return { ok: true, configured: true, account: null };
  const r = await metaAccount(a);
  return r.ok ? { ok: true, configured: true, account: r.account } : r;
}

const clicks = new Map<string, number>();

/**
 * "Opret i Meta": the campaign as a paused traffic campaign, ad set and (with a Facebook page) ad in the site's ad account.
 * The account, page, texts and budget come from the saved strategy, never the browser; only the link comes from the
 * page, and it must point at the site's own domain or Nextview360's tours. The ids are saved on the campaign.
 */
export async function metaCreate(siteId: string, campaignId: string, link: string): Promise<{ ok: true; meta: MetaIds } | { ok: false; error: string; meta?: MetaIds }> {
  const user = await guardSiteAdmin();
  if (!user) return { ok: false, error: "Kun admin." };
  if (typeof siteId !== "string" || typeof campaignId !== "string" || typeof link !== "string") return { ok: false, error: "Forkerte oplysninger." };
  const key = `${siteId}:${campaignId}`;
  const last = clicks.get(key) ?? 0;
  if (Date.now() - last < 15_000) return { ok: false, error: "Vent et øjeblik, og prøv igen." };
  clicks.set(key, Date.now());

  const site = await prisma.site.findUnique({ where: { id: siteId }, select: { name: true, strategy: true, draft: true, versions: { orderBy: { number: "desc" }, take: 1, select: { content: true } } } });
  if (!site) return { ok: false, error: "Siden findes ikke." };
  const s = strategyOf(site.strategy);
  const c = s.campaigns.find((x) => x.id === campaignId);
  if (!c) return { ok: false, error: "Gem kampagnen først (vent et øjeblik, og prøv igen)." };
  if (c.channel !== "meta") return { ok: false, error: "Kampagnen er ikke en Meta-kampagne." };
  if (!s.metaAccount) return { ok: false, error: "Skriv annoncekontoens id under Meta øverst." };
  if (!(c.metaDaily >= 10 && c.metaDaily <= 20000)) return { ok: false, error: "Sæt et dagligt budget på mindst 10 kr." };
  const headline = c.headlines.find((h) => h.trim()) ?? "";
  const text = c.texts.find((t) => t.trim()) ?? "";
  if (s.metaPage && (!headline || !text)) return { ok: false, error: "Kampagnen skal have mindst én overskrift og én tekst." };

  // The link must go to the site itself or to one of our tours - never anywhere else.
  const content = (site.draft ?? site.versions[0]?.content ?? {}) as { domain?: unknown };
  const domain = typeof content.domain === "string" ? content.domain.toLowerCase().replace(/^www\./, "") : "";
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return { ok: false, error: "Linket er ikke gyldigt." };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (url.protocol !== "https:" || !(host === domain || host === "nextview360.dk" || host.endsWith(".nextview360.dk")) || link.length > 1000) return { ok: false, error: "Linket skal gå til kundens egen side eller touren." };

  const r = await createMetaPaused(
    { account: s.metaAccount, page: s.metaPage, name: c.name || "Kampagne", daily: c.metaDaily, start: c.start, link: url.toString(), headline, text, beneficiary: site.name },
    { campaign: c.meta.campaign, adset: c.meta.adset, ad: c.meta.ad }
  );
  const meta: MetaIds = { ...r.ids, at: new Date().toISOString() };
  if (r.ids.campaign !== c.meta.campaign || r.ids.adset !== c.meta.adset || r.ids.ad !== c.meta.ad) {
    // Read again right before writing, so an edit saved meanwhile is kept.
    const fresh = await prisma.site.findUnique({ where: { id: siteId }, select: { strategy: true } });
    const f = strategyOf(fresh?.strategy);
    for (const x of f.campaigns) if (x.id === campaignId) x.meta = meta;
    await prisma.site.update({ where: { id: siteId }, data: { strategy: f as unknown as Prisma.InputJsonValue } });
  }
  return r.ok ? { ok: true, meta } : { ok: false, error: r.error, meta };
}
