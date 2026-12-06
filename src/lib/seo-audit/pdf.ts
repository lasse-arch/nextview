import "server-only";
import { launchHeadlessChromium } from "@/lib/headless-chromium";
import { prisma } from "@/lib/db";
import { seoReportHtml } from "@/lib/seo-audit/report-html";
import type { Scores } from "@/lib/seo-audit/checks";
import type { DeepResult } from "@/lib/seo-audit/deep";
import type { AuditResult } from "@/lib/seo-audit/run";

/** The report as an A4 PDF. JavaScript is off in the page: it's only our own HTML with the site's text escaped in it. */
export async function renderSeoPdf(html: string): Promise<Buffer> {
  const browser = await launchHeadlessChromium();
  try {
    const page = await browser.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setContent(html, { waitUntil: "load" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="font-size:8px;color:#94a3b8;width:100%;text-align:right;padding-right:15mm"><span class="pageNumber"></span>/<span class="totalPages"></span></div>' });
    return Buffer.from(pdf);
  } finally {
    await browser.close();
  }
}

/** A finished analysis as a PDF, with its file name - null when it isn't done. */
export async function seoAuditPdf(id: string): Promise<{ pdf: Buffer; filename: string } | null> {
  const a = await prisma.seoAudit.findUnique({ where: { id } });
  if (!a || a.status !== "DONE" || !a.result || !a.scores) return null;
  const html = seoReportHtml({ createdAt: a.createdAt, scores: a.scores as unknown as Scores, result: a.result as unknown as AuditResult, summary: a.summary, deep: a.deepStatus === "DONE" ? (a.deep as unknown as DeepResult | null) : null });
  const day = a.createdAt.toISOString().slice(0, 10);
  return { pdf: await renderSeoPdf(html), filename: `SEO-og-AI-analyse-${a.host.replace(/[^a-z0-9.-]/gi, "")}-${day}.pdf` };
}
