import "server-only";
import { prisma } from "@/lib/db";
import { sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { LOGIN_LINK_FROM, LOGIN_MAIL_FROM } from "@/lib/customer-login";
import { roleCan } from "@/lib/customer-roles";
import type { ReportNumbers } from "./report-shared";
import { reportNoticeText } from "./report-notice-text";

/*
 * "Mail når rapporten er klar": when a website report is approved on a site with reportMails on, the people on
 * the site's deal who may see numbers (roleCan "stats") get a short mail with the headline numbers and a link
 * to Statistik in /kunde. Once per report - mailedAt is claimed atomically, so approving again (after taking
 * it back) doesn't mail twice. Never fails the approval.
 */
export async function noticeCustomerOfReport(reportId: string): Promise<void> {
  try {
    const r = await prisma.siteReport.findUnique({ where: { id: reportId }, select: { status: true, kind: true, month: true, numbers: true, site: { select: { reportMails: true, dealId: true, liveUrl: true } } } });
    if (!r || r.status !== "godkendt" || !r.site.reportMails || !r.site.dealId) return;
    const claimed = await prisma.siteReport.updateMany({ where: { id: reportId, mailedAt: null }, data: { mailedAt: new Date() } });
    if (!claimed.count) return;
    const now = new Date();
    const access = await prisma.customerAccountDeal.findMany({
      where: { dealId: r.site.dealId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      select: { role: true, canApprove: true, account: { select: { email: true } } },
    });
    const to = [...new Set(access.filter((a) => roleCan(a, "stats")).map((a) => a.account.email.toLowerCase()))].slice(0, 10);
    if (!to.length) return;
    const s = (r.numbers as unknown as ReportNumbers).site;
    const { subject, body } = reportNoticeText({
      domain: r.site.liveUrl ? new URL(r.site.liveUrl).host : "jeres hjemmeside",
      link: `${getAppBaseUrl()}/kunde?side=tal`,
      launch: r.kind === "lancering",
      month: r.month,
      visits: s.visitsCounted ? s.visits : s.views,
      visitsCounted: s.visitsCounted,
      actions: s.actions,
      leads: s.leads,
    });
    for (const address of to) {
      await sendSystemMail(null, { to: [address], subject, bodyText: body, fromName: "Nextview360", fromAddress: LOGIN_LINK_FROM, replyTo: LOGIN_MAIL_FROM }).catch((err: unknown) => console.error("report-notice:", err instanceof Error ? err.message : "fejl"));
    }
  } catch (err) {
    console.error("report-notice:", err instanceof Error ? err.message : "fejl");
  }
}
