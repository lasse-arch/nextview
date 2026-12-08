import "server-only";
import { prisma } from "@/lib/db";
import { sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { LOGIN_LINK_FROM, LOGIN_MAIL_FROM } from "@/lib/customer-login";
import { roleCan } from "@/lib/customer-roles";
import { LEAD_NOTICE_MINUTES, leadNoticeText } from "./lead-notice-text";

/*
 * "Mail til kunden ved ny henvendelse": when a form message comes in on a customer's site with leadMails on,
 * the people on the site's deal who may see messages (roleCan "entries": owners and staff) get a short mail
 * with a link to /kunde. No name or message in it. At most one mail per site per quarter of an hour - the
 * claim on leadMailAt is atomic, so two messages at once give one mail. Never fails the form.
 */
export async function noticeCustomerOfLead(siteId: string, kind: string | null): Promise<void> {
  try {
    const site = await prisma.site.findUnique({ where: { id: siteId }, select: { leadMails: true, dealId: true, liveUrl: true } });
    if (!site?.leadMails || !site.dealId) return;
    const since = new Date(Date.now() - LEAD_NOTICE_MINUTES * 60_000);
    const claimed = await prisma.site.updateMany({ where: { id: siteId, leadMails: true, OR: [{ leadMailAt: null }, { leadMailAt: { lt: since } }] }, data: { leadMailAt: new Date() } });
    if (!claimed.count) return;
    const now = new Date();
    const access = await prisma.customerAccountDeal.findMany({
      where: { dealId: site.dealId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { role: true, canApprove: true, account: { select: { email: true } } },
    });
    const to = [...new Set(access.filter((a) => roleCan(a, "entries")).map((a) => a.account.email.toLowerCase()))].slice(0, 10);
    if (!to.length) return;
    const domain = site.liveUrl ? new URL(site.liveUrl).host : "jeres hjemmeside";
    const { subject, body } = leadNoticeText({ domain, link: `${getAppBaseUrl()}/kunde?side=henvendelser`, visit: kind === "besoeg" });
    // One mail per person, so nobody sees who else gets it.
    for (const address of to) {
      await sendSystemMail(null, { to: [address], subject, bodyText: body, fromName: "Nextview360", fromAddress: LOGIN_LINK_FROM, replyTo: LOGIN_MAIL_FROM }).catch((err: unknown) => console.error("lead-notice:", err instanceof Error ? err.message : "fejl"));
    }
  } catch (err) {
    console.error("lead-notice:", err instanceof Error ? err.message : "fejl");
  }
}
