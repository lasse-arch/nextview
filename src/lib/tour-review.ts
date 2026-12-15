import "server-only";
import { peopleReviewProblem } from "@/lib/tour-people-gate";
import { after } from "next/server";
import { filmingTime } from "@/lib/filming-time";
import { goLiveAfterApproval } from "@/lib/auto-live";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { resendReady, sendSystemMail } from "@/lib/system-mail";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { reviewUrl } from "@/lib/public-urls";
import { dealName } from "@/lib/labels";
import { logActivity } from "@/lib/activity";
import { LOGIN_MAIL_FROM, normalizeEmail, welcomeLoginLink, WELCOME_DAYS } from "@/lib/customer-login";
import { PHONE, WELCOME_MAIL_SENDER } from "@/lib/welcome-mail";
import { parseContractProducts } from "@/lib/contract-template-data";
import { notifyTeam } from "@/lib/notification-service";
import { ringBell } from "@/lib/team-notifications";

/*
 * "Send til gennemgang": the customer gets a mail with the tour in its review
 * mode (/p/<token>) - they walk around, leave corrections right where they
 * stand ("Giv feedback"), and press "Godkend touren" when they're happy (in
 * the tour or on their customer page). We can send reminders, and approve it
 * ourselves when we don't hear back. Approving tells the team.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Who gets the review mails: the one chosen when it was sent (reviewEmail), otherwise the deal's contact. */
export function reviewRecipient(tour: { reviewEmail: string | null; reviewName: string | null }, deal: { contactEmail: string | null; contactName: string | null }) {
  const email = tour.reviewEmail ?? deal.contactEmail;
  return email ? { email: normalizeEmail(email), name: tour.reviewEmail ? tour.reviewName : deal.contactName } : null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildReviewMail(input: {
  contactName: string | null;
  customerName: string;
  reviewLink: string;
  portal: { link: string; days: number } | null;
  reminder: boolean;
  language: "da" | "en";
}): { subject: string; bodyText: string; bodyHtml: string } {
  const first = input.contactName?.trim().split(/\s+/)[0] || null;
  const t =
    input.language === "en"
      ? {
          subject: input.reminder ? `Reminder: your Nextview360 tour is waiting for your feedback - ${input.customerName}` : `Your Nextview360 tour is ready - ${input.customerName}`,
          greeting: `Hi ${first ?? "there"},`,
          intro: input.reminder
            ? "A friendly reminder: your Nextview360 tour is still waiting for you to have a look - we would love to hear what you think before it goes live."
            : "Your Nextview360 tour is ready, and we would love to hear what you think before it goes live.",
          button: "See the tour and give feedback",
          howTitle: "How it works:",
          how: [
            "Walk around the tour as a visitor would.",
            "See something that should be changed? Stand at the spot, press \"Give feedback\" and write what you'd like changed - then we can see exactly where. Or simply reply to this e-mail with your corrections.",
            "Happy with it? Press \"Approve the tour\".",
          ],
          portalTitle: "Your own customer page is now open",
          portal: "Here you can always find the tour and see your corrections - and once the tour is live, you can follow how many visit it and what they look at.",
          portalButton: "Go to your customer page",
          portalAfter: (d: number) => `The button logs you straight in and works once in the next ${d} days. Later, log in at nextview360.dk/login with this e-mail.`,
          contact: `Questions? Just reply to this e-mail or call +45 ${PHONE}.`,
          bye: "Kind regards",
        }
      : {
          subject: input.reminder ? `Påmindelse: Jeres Nextview360-tour venter på jeres feedback - ${input.customerName}` : `Jeres Nextview360-tour er klar - ${input.customerName}`,
          greeting: `Hej ${first ?? "der"},`,
          intro: input.reminder
            ? "En venlig påmindelse: Jeres Nextview360-tour venter stadig på, at I kigger på den - vi vil meget gerne høre, hvad I synes, før den går live."
            : "Jeres Nextview360-tour er klar, og vi vil meget gerne høre, hvad I synes, før den går live.",
          button: "Se touren og giv feedback",
          howTitle: "Sådan gør I:",
          how: [
            "Gå rundt i touren, som en besøgende ville gøre.",
            "Ser I noget, der skal rettes? Stil jer det rigtige sted, tryk \"Giv feedback\" og skriv, hvad I gerne vil have ændret. Så kan vi se præcis hvor. Ellers er I velkomne til at sende rettelser tilbage på denne mail.",
            "Er I tilfredse? Tryk \"Godkend touren\".",
          ],
          portalTitle: "Jeres egen kundeside er nu åben",
          portal: "Her kan I altid finde touren, se jeres rettelser, og når touren er live, kan I følge, hvor mange der besøger den, og hvad de kigger på.",
          portalButton: "Gå til jeres kundeside",
          portalAfter: (d: number) => `Knappen logger jer direkte ind og virker én gang de næste ${d} dage. Senere logger I ind på nextview360.dk/login med denne e-mail.`,
          contact: `Har I spørgsmål, så svar bare direkte på denne mail eller ring på ${PHONE}.`,
          bye: "Med venlig hilsen",
        };
  const bodyText = [
    t.greeting,
    "",
    t.intro,
    "",
    `${t.button}: ${input.reviewLink}`,
    "",
    t.howTitle,
    ...t.how.map((h, i) => `${i + 1}. ${h}`),
    ...(input.portal ? ["", t.portalTitle, t.portal, `${t.portalButton}: ${input.portal.link}`, t.portalAfter(input.portal.days)] : []),
    "",
    t.contact,
    "",
    t.bye,
    "Nextview360",
  ].join("\n");
  const pill = (href: string, text: string, primary: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:bold;${primary ? "background:#0f2a3d;color:#ffffff" : "background:#eef2f5;color:#0f2a3d"}">${esc(text)}</a>`;
  const bodyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1e293b;max-width:560px">
<p style="margin:0 0 20px"><img src="${esc(getAppBaseUrl())}/logo.png" alt="Nextview360" width="159" height="32" style="display:block;border:0;height:32px;width:auto"></p>
<p>${esc(t.greeting)}</p>
<p>${esc(t.intro)}</p>
<p style="margin:20px 0">${pill(input.reviewLink, t.button, true)}</p>
<p style="margin-bottom:4px"><b>${esc(t.howTitle)}</b></p>
<ol style="margin-top:0;padding-left:20px">${t.how.map((h) => `<li style="margin-bottom:4px">${esc(h)}</li>`).join("")}</ol>
${input.portal ? `<p style="margin:24px 0 4px"><b>${esc(t.portalTitle)}</b></p><p style="margin-top:0">${esc(t.portal)}</p><p>${pill(input.portal.link, t.portalButton, false)}</p><p style="font-size:12px;color:#64748b">${esc(t.portalAfter(input.portal.days))}</p>` : ""}
<p style="margin-top:20px">${esc(t.contact)}</p>
<p>${esc(t.bye)}<br>Nextview360</p>
</div>`;
  return { subject: t.subject, bodyText, bodyHtml };
}

/**
 * The texts of the combined mails ("Send samlet til gennemgang", its reminder and "rettelser lavet" for several tours)
 * are shown to the owner before any goes out - until then the combined send refuses, and "rettelser lavet" goes per tour.
 */
export const REVIEW_BATCH_TEXT_APPROVED = true;

/** "Send samlet til gennemgang": several tours for the same customer in one mail - each with its own button. */
export function buildBatchReviewMail(input: {
  contactName: string | null;
  tours: { name: string; link: string }[];
  portal: { link: string; days: number } | null;
  reminder: boolean;
  language: "da" | "en";
}): { subject: string; bodyText: string; bodyHtml: string } {
  const first = input.contactName?.trim().split(/\s+/)[0] || null;
  const n = input.tours.length;
  const t =
    input.language === "en"
      ? {
          subject: input.reminder ? `Reminder: ${n} Nextview360 tours are waiting for your feedback` : `Your ${n} Nextview360 tours are ready`,
          greeting: `Hi ${first ?? "there"},`,
          intro: input.reminder
            ? `A friendly reminder: ${n === 1 ? "one of your Nextview360 tours is" : `${n} of your Nextview360 tours are`} still waiting for you to have a look - we would love to hear what you think before they go live.`
            : `Your ${n} Nextview360 tours are ready, and we would love to hear what you think before they go live.`,
          button: "See the tour",
          howTitle: "How it works:",
          how: [
            "Open each tour and walk around it as a visitor would.",
            "See something that should be changed? Stand at the spot, press \"Give feedback\" and write what you'd like changed - then we can see exactly where. Or simply reply to this e-mail and tell us which tour it is about.",
            "Happy with a tour? Press \"Approve the tour\" in it. Each tour is approved on its own, so the ones that are ready can go live straight away.",
          ],
          portalTitle: "Your own customer page is now open",
          portal: "Here you can always find your tours and see your corrections - and once they are live, you can follow how many visit them and what they look at.",
          portalButton: "Go to your customer page",
          portalAfter: (d: number) => `The button logs you straight in and works once in the next ${d} days. Later, log in at nextview360.dk/login with this e-mail.`,
          contact: `Questions? Just reply to this e-mail or call +45 ${PHONE}.`,
          bye: "Kind regards",
        }
      : {
          subject: input.reminder ? `Påmindelse: ${n} Nextview360-tours venter på jeres feedback` : `Jeres ${n} Nextview360-tours er klar`,
          greeting: `Hej ${first ?? "der"},`,
          intro: input.reminder
            ? `En venlig påmindelse: ${n === 1 ? "En af jeres Nextview360-tours venter" : `${n} af jeres Nextview360-tours venter`} stadig på, at I kigger på ${n === 1 ? "den" : "dem"} - vi vil meget gerne høre, hvad I synes, før de går live.`
            : `Jeres ${n} Nextview360-tours er klar, og vi vil meget gerne høre, hvad I synes, før de går live.`,
          button: "Se touren",
          howTitle: "Sådan gør I:",
          how: [
            "Åbn hver tour, og gå rundt i den, som en besøgende ville gøre.",
            "Ser I noget, der skal rettes? Stil jer det rigtige sted, tryk \"Giv feedback\" og skriv, hvad I gerne vil have ændret. Så kan vi se præcis hvor. Ellers er I velkomne til at svare på denne mail - skriv bare, hvilken tour det gælder.",
            "Er I tilfredse med en tour? Tryk \"Godkend touren\" i den. Hver tour godkendes for sig, så de, der er klar, kan gå live med det samme.",
          ],
          portalTitle: "Jeres egen kundeside er nu åben",
          portal: "Her kan I altid finde jeres tours og se jeres rettelser, og når de er live, kan I følge, hvor mange der besøger dem, og hvad de kigger på.",
          portalButton: "Gå til jeres kundeside",
          portalAfter: (d: number) => `Knappen logger jer direkte ind og virker én gang de næste ${d} dage. Senere logger I ind på nextview360.dk/login med denne e-mail.`,
          contact: `Har I spørgsmål, så svar bare direkte på denne mail eller ring på ${PHONE}.`,
          bye: "Med venlig hilsen",
        };
  const bodyText = [
    t.greeting,
    "",
    t.intro,
    "",
    ...input.tours.map((x) => `${x.name}: ${x.link}`),
    "",
    t.howTitle,
    ...t.how.map((h, i) => `${i + 1}. ${h}`),
    ...(input.portal ? ["", t.portalTitle, t.portal, `${t.portalButton}: ${input.portal.link}`, t.portalAfter(input.portal.days)] : []),
    "",
    t.contact,
    "",
    t.bye,
    "Nextview360",
  ].join("\n");
  const pill = (href: string, text: string, primary: boolean) =>
    `<a href="${esc(href)}" style="display:inline-block;padding:9px 18px;border-radius:999px;text-decoration:none;font-weight:bold;white-space:nowrap;${primary ? "background:#0f2a3d;color:#ffffff" : "background:#eef2f5;color:#0f2a3d"}">${esc(text)}</a>`;
  const rows = input.tours
    .map((x) => `<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid #e2e8f0;font-weight:bold">${esc(x.name)}</td><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right">${pill(x.link, t.button, true)}</td></tr>`)
    .join("");
  const bodyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1e293b;max-width:560px">
<p style="margin:0 0 20px"><img src="${esc(getAppBaseUrl())}/logo.png" alt="Nextview360" width="159" height="32" style="display:block;border:0;height:32px;width:auto"></p>
<p>${esc(t.greeting)}</p>
<p>${esc(t.intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:16px 0 20px">${rows}</table>
<p style="margin-bottom:4px"><b>${esc(t.howTitle)}</b></p>
<ol style="margin-top:0;padding-left:20px">${t.how.map((h) => `<li style="margin-bottom:4px">${esc(h)}</li>`).join("")}</ol>
${input.portal ? `<p style="margin:24px 0 4px"><b>${esc(t.portalTitle)}</b></p><p style="margin-top:0">${esc(t.portal)}</p><p>${pill(input.portal.link, t.portalButton, false)}</p><p style="font-size:12px;color:#64748b">${esc(t.portalAfter(input.portal.days))}</p>` : ""}
<p style="margin-top:20px">${esc(t.contact)}</p>
<p>${esc(t.bye)}<br>Nextview360</p>
</div>`;
  return { subject: t.subject, bodyText, bodyHtml };
}

/** "Jeres rettelser er lavet" for several tours sent together: what was corrected, per tour, and a button for each. */
export function buildBatchFixesDoneMail(input: {
  contactName: string | null;
  /** Only the tours with corrections done; `fixes` are the customer's own words (outside text: only ever escaped). */
  tours: { name: string; link: string; fixes: string[] }[];
  language: "da" | "en";
}): { subject: string; bodyText: string; bodyHtml: string } {
  const first = input.contactName?.trim().split(/\s+/)[0] || null;
  const t =
    input.language === "en"
      ? {
          subject: "Your corrections are done",
          greeting: `Hi ${first ?? "there"},`,
          intro: "We have now made all the corrections you sent for your Nextview360 tours.",
          fixedTitle: "What we have corrected:",
          ask: "Have another look at your tours and approve each of them if everything looks right. Then we put them out, and they are ready to be shared.",
          button: "See the tour and approve",
          more: "If anything still needs correcting, you can write it directly in the tour as before or reply to this e-mail.",
          bye: "Kind regards",
        }
      : {
          subject: "Jeres rettelser er lavet",
          greeting: `Hej ${first ?? "der"},`,
          intro: "Nu har vi lavet alle de rettelser, I sendte til jeres Nextview360-tours.",
          fixedTitle: "Det har vi rettet:",
          ask: "Se jeres tours igen, og godkend hver af dem, hvis alt ser rigtigt ud. Så lægger vi dem ud, og de er klar til at blive delt.",
          button: "Se touren og godkend",
          more: "Er der stadig noget, der skal rettes, kan I skrive det direkte i touren som før eller svare på denne mail.",
          bye: "Med venlig hilsen",
        };
  const clean = (fixes: string[]) => fixes.map((f) => f.replace(/\s+/g, " ").trim()).filter(Boolean).map((f) => (f.length > 200 ? `${f.slice(0, 197)}...` : f));
  const tours = input.tours.map((x) => ({ ...x, fixes: clean(x.fixes) }));
  const bodyText = [
    t.greeting,
    "",
    t.intro,
    "",
    t.ask,
    ...tours.flatMap((x) => ["", x.name, ...(x.fixes.length ? [t.fixedTitle, ...x.fixes.map((f) => `- ${f}`)] : []), `${t.button}: ${x.link}`]),
    "",
    t.more,
    "",
    t.bye,
    "Nextview360",
  ].join("\n");
  const bodyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1e293b;max-width:560px">
<p style="margin:0 0 20px"><img src="${esc(getAppBaseUrl())}/logo.png" alt="Nextview360" width="159" height="32" style="display:block;border:0;height:32px;width:auto"></p>
<p>${esc(t.greeting)}</p>
<p>${esc(t.intro)}</p>
<p>${esc(t.ask)}</p>
${tours
  .map(
    (x) => `<div style="margin:18px 0;padding:14px 16px;border:1px solid #e2e8f0;border-radius:12px">
<p style="margin:0 0 6px;font-weight:bold;font-size:15px">${esc(x.name)}</p>
${x.fixes.length ? `<p style="margin:0 0 4px;color:#64748b">${esc(t.fixedTitle)}</p><ul style="margin-top:0;padding-left:20px">${x.fixes.map((f) => `<li style="margin-bottom:4px">${esc(f)}</li>`).join("")}</ul>` : ""}
<p style="margin:10px 0 0"><a href="${esc(x.link)}" style="display:inline-block;padding:9px 18px;border-radius:999px;text-decoration:none;font-weight:bold;background:#0f2a3d;color:#ffffff">${esc(t.button)}</a></p>
</div>`
  )
  .join("\n")}
<p>${esc(t.more)}</p>
<p>${esc(t.bye)}<br>Nextview360</p>
</div>`;
  return { subject: t.subject, bodyText, bodyHtml };
}

/** "Jeres rettelser er lavet": the corrections they sent are done - see the tour again and approve it. */
export function buildFixesDoneMail(input: {
  contactName: string | null;
  customerName: string;
  reviewLink: string;
  /** The customer's own words, one per correction (outside text: only ever escaped). */
  fixes: string[];
  language: "da" | "en";
}): { subject: string; bodyText: string; bodyHtml: string } {
  const first = input.contactName?.trim().split(/\s+/)[0] || null;
  const t =
    input.language === "en"
      ? {
          subject: `Your corrections are done - ${input.customerName}`,
          greeting: `Hi ${first ?? "there"},`,
          intro: "We have now made all the corrections you sent for your Nextview360 tour.",
          fixedTitle: "What we have corrected:",
          ask: "Have another look at the tour and approve it if everything looks right. Then we put it out, and it is ready to be shared.",
          button: "See the tour and approve",
          more: "If anything still needs correcting, you can write it directly in the tour as before or reply to this e-mail.",
          bye: "Kind regards",
        }
      : {
          subject: `Jeres rettelser er lavet - ${input.customerName}`,
          greeting: `Hej ${first ?? "der"},`,
          intro: "Nu har vi lavet alle de rettelser, I sendte til jeres Nextview360-tour.",
          fixedTitle: "Det har vi rettet:",
          ask: "Se touren igen, og godkend den, hvis alt ser rigtigt ud. Så lægger vi den ud, og den er klar til at blive delt.",
          button: "Se touren og godkend",
          more: "Er der stadig noget, der skal rettes, kan I skrive det direkte i touren som før eller svare på denne mail.",
          bye: "Med venlig hilsen",
        };
  // Their own words, shortened and on one line each.
  const fixes = input.fixes.map((f) => f.replace(/\s+/g, " ").trim()).filter(Boolean).map((f) => (f.length > 200 ? `${f.slice(0, 197)}...` : f));
  const bodyText = [
    t.greeting,
    "",
    t.intro,
    ...(fixes.length ? ["", t.fixedTitle, ...fixes.map((f) => `- ${f}`)] : []),
    "",
    t.ask,
    "",
    `${t.button}: ${input.reviewLink}`,
    "",
    t.more,
    "",
    t.bye,
    "Nextview360",
  ].join("\n");
  const bodyHtml = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1e293b;max-width:560px">
<p style="margin:0 0 20px"><img src="${esc(getAppBaseUrl())}/logo.png" alt="Nextview360" width="159" height="32" style="display:block;border:0;height:32px;width:auto"></p>
<p>${esc(t.greeting)}</p>
<p>${esc(t.intro)}</p>
${fixes.length ? `<p style="margin-bottom:4px"><b>${esc(t.fixedTitle)}</b></p><ul style="margin-top:0;padding-left:20px">${fixes.map((f) => `<li style="margin-bottom:4px">${esc(f)}</li>`).join("")}</ul>` : ""}
<p>${esc(t.ask)}</p>
<p style="margin:20px 0"><a href="${esc(input.reviewLink)}" style="display:inline-block;padding:11px 20px;border-radius:999px;text-decoration:none;font-weight:bold;background:#0f2a3d;color:#ffffff">${esc(t.button)}</a></p>
<p>${esc(t.more)}</p>
<p>${esc(t.bye)}<br>Nextview360</p>
</div>`;
  return { subject: t.subject, bodyText, bodyHtml };
}

/**
 * When the last open correction on a tour is marked done: the customer is
 * told in one mail (from info@, answers go there) with what was corrected
 * and the review link to approve. Only while the tour is out for review and
 * not approved, and only corrections they haven't been told about - marking
 * one done again (after reopening it) sends nothing new. Returns who was
 * mailed, or null when no mail was due.
 */
export async function sendFixesDoneMail(slug: string, actor: { id: string; name: string }, manual = false): Promise<string | null> {
  const tour = await prisma.tour.findUnique({
    where: { slug },
    select: { reviewToken: true, reviewSentAt: true, reviewApprovedAt: true, reviewBatch: true, reviewEmail: true, reviewName: true, reviewEmail2: true, reviewName2: true, deal: { select: { id: true, companyName: true, displayName: true, contactName: true, contactEmail: true, contractProducts: true } } },
  });
  // Sent together with others: one mail for them all, once none of them has an open correction.
  if (!manual && tour?.reviewBatch && REVIEW_BATCH_TEXT_APPROVED) return sendBatchFixesDoneMail(tour.reviewBatch, actor);
  const deal = tour?.deal;
  const who = tour && deal ? reviewRecipient(tour, deal) : null;
  // Pressed by hand ("Send nu"): also with corrections still open, and then with every done one if all were told before.
  if (manual) {
    if (!tour?.reviewToken) throw new Error("Touren er ikke sendt til gennemgang endnu - der er intet link at sende.");
    if (!who) throw new Error("Kunden har ingen kontakt-e-mail på dealen.");
  } else {
    if (!tour?.reviewToken || !tour.reviewSentAt || tour.reviewApprovedAt || !deal || !who) return null;
    if (await prisma.tourFeedback.count({ where: { tourSlug: slug, status: "open" } })) return null;
  }
  const done = (reportedAt: null | undefined) => prisma.tourFeedback.findMany({ where: { tourSlug: slug, status: "done", ...(reportedAt === null ? { reportedAt: null } : {}) }, orderBy: { createdAt: "asc" }, take: 30, select: { id: true, text: true } });
  let fixes = await done(null);
  if (!fixes.length && manual) {
    // Nothing new since the last mail: not sent again if it went out a short while ago (two presses, or the automatic one just before).
    const last = deal ? await prisma.systemMail.findFirst({ where: { dealId: deal.id, kind: "review_fixed", error: null }, orderBy: { sentAt: "desc" }, select: { sentAt: true } }) : null;
    const mins = last ? Math.floor((Date.now() - last.sentAt.getTime()) / 60_000) : null;
    if (mins !== null && mins < 60) throw new Error(`Mailen er allerede sendt for ${mins < 1 ? "under et minut" : mins === 1 ? "1 minut" : `${mins} minutter`} siden, og der er ingen nye rettelser siden. Den sendes ikke igen.`);
    fixes = await done(undefined);
  }
  if (!fixes.length && !manual) return null;
  if (!deal || !who) return null;
  const to = who.email;
  if (!EMAIL.test(to)) throw new Error(`E-mailen ser forkert ud (${to}).`);
  const sender = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
  const canSend = Boolean(sender) || resendReady();
  const dev = !canSend && process.env.NODE_ENV !== "production";
  if (!canSend && !dev) throw new Error(`Ingen mail-afsender: sæt RESEND_API_KEY i Vercel, eller forbind Gmail for ${WELCOME_MAIL_SENDER} under Indstillinger → E-mail.`);
  // The second person gets it too (their own greeting).
  const second = tour.reviewEmail2 && normalizeEmail(tour.reviewEmail2) !== normalizeEmail(to) && EMAIL.test(tour.reviewEmail2) ? { email: normalizeEmail(tour.reviewEmail2), name: tour.reviewName2 } : null;
  const mailFor = (name: string | null | undefined) =>
    buildFixesDoneMail({
      contactName: name ?? null,
      customerName: dealName(deal),
      reviewLink: reviewUrl(tour.reviewToken!, getAppBaseUrl(), slug),
      fixes: fixes.map((f) => f.text),
      language: parseContractProducts(deal.contractProducts)?.language === "en" ? "en" : "da",
    });
  const mail = mailFor(who.name);
  // Marked as told first: two quick presses mustn't send it twice (a failed send puts them back).
  const ids = fixes.map((f) => f.id);
  const claimed = await prisma.tourFeedback.updateMany({ where: { id: { in: ids }, ...(manual ? {} : { reportedAt: null }) }, data: { reportedAt: new Date() } });
  if (claimed.count !== ids.length) return null;
  if (canSend) {
    try {
      await sendSystemMail(sender, { to: [to], subject: mail.subject, bodyText: mail.bodyText, bodyHtml: mail.bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
    } catch (err) {
      await prisma.tourFeedback.updateMany({ where: { id: { in: ids } }, data: { reportedAt: null } }).catch(() => {});
      await prisma.systemMail.create({ data: { dealId: deal.id, kind: "review_fixed", to, subject: mail.subject, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) } }).catch(() => {});
      throw err;
    }
  } else {
    // On a developer's machine there's no Gmail to send from - the mail goes to the server log instead.
    console.log(`[rettelser lavet] Mail til ${to}: ${mail.subject}\n${mail.bodyText}`);
  }
  await prisma.systemMail.create({ data: { dealId: deal.id, kind: "review_fixed", to, subject: mail.subject } }).catch(() => {});
  let secondSent = false;
  if (second) {
    const m2 = mailFor(second.name);
    try {
      if (canSend) await sendSystemMail(sender, { to: [second.email], subject: m2.subject, bodyText: m2.bodyText, bodyHtml: m2.bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
      else console.log(`[rettelser lavet] Mail til ${second.email}: ${m2.subject}`);
      await prisma.systemMail.create({ data: { dealId: deal.id, kind: "review_fixed", to: second.email, subject: m2.subject } }).catch(() => {});
      secondSent = true;
    } catch (err) {
      await prisma.systemMail.create({ data: { dealId: deal.id, kind: "review_fixed", to: second.email, subject: m2.subject, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) } }).catch(() => {});
    }
  }
  // Everyone it went to (and one that failed) in the one line.
  const sentTo = secondSent ? `${to} og ${second!.email}` : to;
  const failed = second && !secondSent ? ` (kunne ikke sendes til ${second.email})` : "";
  await logActivity({ type: "DEAL_UPDATED", message: `Rettelser lavet - mail sendt til ${sentTo}${failed}: ${dealName(deal)}`, actorId: actor.id, dealId: deal.id });
  return sentTo;
}

/**
 * Sends the review mail (or a reminder) to the customer's contact e-mail -
 * from info@nextview360.dk (answers go there) - and opens their customer
 * page for that e-mail (as "Giv kunden adgang" does: the deal and its
 * locations, nothing else), with a login button in the same mail. Turns the
 * review link on if it's off.
 */
export async function sendReviewMail(
  slug: string,
  actor: { id: string; name: string },
  reminder: boolean,
  /** Someone else than the deal's contact (kept for reminders and "rettelser lavet"). Empty e-mail = back to the contact. */
  recipient?: { email: string; name: string },
): Promise<{ to: string; token: string }> {
  const tour = await prisma.tour.findUnique({
    where: { slug },
    select: { slug: true, reviewToken: true, reviewApprovedAt: true, reviewEmail: true, reviewName: true, reviewEmail2: true, reviewName2: true, deal: { select: { id: true, companyName: true, displayName: true, contactName: true, contactEmail: true, contractProducts: true, filmingActualMinutes: true, branches: { select: { id: true } } } } },
  });
  const deal = tour?.deal;
  if (!tour || !deal) throw new Error("Touren er ikke koblet til en kunde i Arpo.");
  // When the customer approves, the tour goes live by itself - and Live needs the filming time.
  if (!reminder && (await filmingTime(deal)).minutes == null) throw new Error("Udfyld filmtiden først - så kan touren gå live af sig selv, når kunden godkender.");
  // Nobody may be standing in a scan when the customer sees the tour: "Personer i scans" first.
  if (!reminder) {
    const people = await peopleReviewProblem(slug);
    if (people) throw new Error(people);
  }
  // A chosen recipient: their own e-mail (none = the deal's contact again) - saved with the tour once the mail is sent.
  const chosen = recipient
    ? recipient.email.trim() && normalizeEmail(recipient.email) !== normalizeEmail(deal.contactEmail ?? "")
      ? { reviewEmail: normalizeEmail(recipient.email).slice(0, 200), reviewName: recipient.name.trim().slice(0, 120) || null }
      : { reviewEmail: null, reviewName: null }
    : { reviewEmail: tour.reviewEmail, reviewName: tour.reviewName };
  const who = reviewRecipient(chosen, deal);
  if (!who) throw new Error("Kunden har ingen kontakt-e-mail på dealen - tilføj den først, eller skriv en e-mail herover.");
  const to = who.email;
  if (!EMAIL.test(to)) throw new Error(`E-mailen ser forkert ud (${to}).`);
  const sender = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
  const canSend = Boolean(sender) || resendReady();
  const dev = !canSend && process.env.NODE_ENV !== "production";
  if (!canSend && !dev) throw new Error(`Ingen mail-afsender: sæt RESEND_API_KEY i Vercel, eller forbind Gmail for ${WELCOME_MAIL_SENDER} under Indstillinger → E-mail.`);
  const token = tour.reviewToken ?? randomBytes(12).toString("base64url");

  /** One person: their customer page opened for this deal, and the mail - the same for the second recipient. */
  const deliver = async (to: string, name: string | null | undefined): Promise<boolean> => {
    const who = { email: to, name };
    // Their customer page: the contact e-mail gets access to this deal (and its locations) - only the deal's own contact.
    const existing = await prisma.customerAccount.findUnique({ where: { email: to }, select: { id: true, deals: { where: { dealId: deal.id }, select: { dealId: true } } } });
    const account =
      existing ??
      (await prisma.customerAccount.create({ data: { email: to, name: who.name?.trim() || null, invitedByName: actor.name }, select: { id: true, deals: { select: { dealId: true } } } }));
    const newAccess = !account.deals.length;
    // The deal's own contact is the owner (contract, users); anyone else we send it to may look, write notes and approve - never more.
    const isContact = normalizeEmail(to) === normalizeEmail(deal.contactEmail ?? "");
    const access = isContact ? { role: "OWNER" as const, canApprove: true } : { role: "STAFF" as const, canApprove: true };
    for (const id of [deal.id, ...deal.branches.map((b) => b.id)]) {
      await prisma.customerAccountDeal.upsert({ where: { accountId_dealId: { accountId: account.id, dealId: id } }, create: { accountId: account.id, dealId: id, ...access }, update: {} });
    }
    const portal = { link: await welcomeLoginLink(account.id), days: WELCOME_DAYS };

    const mail = buildReviewMail({
      contactName: who.name ?? null,
      customerName: dealName(deal),
      reviewLink: reviewUrl(token, getAppBaseUrl(), slug),
      portal,
      reminder,
      language: parseContractProducts(deal.contractProducts)?.language === "en" ? "en" : "da",
    });
    const kind = reminder ? "review_reminder" : "review";
    if (canSend) {
      try {
        await sendSystemMail(sender, { to: [to], subject: mail.subject, bodyText: mail.bodyText, bodyHtml: mail.bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
      } catch (err) {
        await prisma.systemMail.create({ data: { dealId: deal.id, accountId: account.id, kind, to, subject: mail.subject, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) } }).catch(() => {});
        throw err;
      }
    } else {
      // On a developer's machine there's no Gmail to send from - the links go to the server log instead.
      console.log(`[gennemgang] Mail til ${to}: ${mail.subject}\n${mail.bodyText}`);
    }
    await prisma.systemMail.create({ data: { dealId: deal.id, accountId: account.id, kind, to, subject: mail.subject } }).catch(() => {});
    if (newAccess) await prisma.note.create({ data: { dealId: deal.id, authorId: actor.id, kind: "MANUAL", body: `Kundesiden åbnet for ${to} med mailen om gennemgang af touren.` } }).catch(() => {});
    return newAccess;
  };
  const newAccess = await deliver(who.email, who.name);
  // The second person (e.g. the director and the head of house): the same mail and page - never a failure for the first.
  const second = tour.reviewEmail2 && normalizeEmail(tour.reviewEmail2) !== normalizeEmail(to) && EMAIL.test(tour.reviewEmail2) ? tour.reviewEmail2 : null;
  const sent2 = second
    ? await deliver(normalizeEmail(second), tour.reviewName2).then(
        () => true,
        (err) => (console.error("gennemgang til modtager 2", err), false),
      )
    : false;
  const now = new Date();
  await prisma.tour.update({
    where: { slug },
    data: reminder ? { ...chosen, reviewToken: token, reviewRemindedAt: now, reviewReminders: { increment: 1 } } : { ...chosen, reviewToken: token, reviewBatch: null, reviewSentAt: now, reviewApprovedAt: null, reviewApprovedBy: null, reviewFirstSeenAt: null, reviewLastSeenAt: null, reviewSeen: 0 },
  });
  await logActivity({ type: "DEAL_UPDATED", message: `${reminder ? "Påmindelse om gennemgang" : "Tour sendt til gennemgang"}${newAccess ? " (kundesiden åbnet)" : ""}: ${dealName(deal)}`, actorId: actor.id, dealId: deal.id });
  // The deal moves on to "Gennemgang inden live" (from Kontrakt underskrevet or Filmet - never back from Live).
  if (!reminder) {
    const moved = await prisma.deal.updateMany({ where: { id: deal.id, stage: { in: ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED"] } }, data: { stage: "REVIEW" } });
    if (moved.count) {
      await prisma.deal.updateMany({ where: { id: deal.id, filmedAt: null }, data: { filmedAt: now } });
      await logActivity({ type: "DEAL_STAGE_REVIEW", message: `${dealName(deal)} er til gennemgang inden live`, actorId: actor.id, dealId: deal.id });
    }
  }
  return { to: sent2 && second ? `${to} og ${normalizeEmail(second)}` : to, token };
}

/**
 * The tour is approved - by the customer (in the tour or on their page: the
 * team is told) or by us. Approving again changes nothing.
 */
export async function approveTour(slug: string, by: { name: string; customer: boolean; actorId?: string }): Promise<{ already: boolean }> {
  const tour = await prisma.tour.findUnique({ where: { slug }, select: { name: true, reviewApprovedAt: true, dealId: true, deal: { select: { companyName: true, displayName: true } } } });
  if (!tour) throw new Error("Touren findes ikke.");
  if (tour.reviewApprovedAt) return { already: true };
  const who = by.name.trim().slice(0, 80) || (by.customer ? "Kunden" : "Nextview360");
  await prisma.tour.update({ where: { slug }, data: { reviewApprovedAt: new Date(), reviewApprovedBy: by.customer ? `${who} (kunden)` : who } });
  const name = tour.deal ? dealName(tour.deal) : tour.name;
  await logActivity({ type: "DEAL_UPDATED", message: `Touren er godkendt${by.customer ? " af kunden" : ""}: ${name}`, actorId: by.actorId, dealId: tour.dealId });
  if (by.customer) {
    const open = await prisma.tourFeedback.count({ where: { tourSlug: slug, status: "open" } });
    await ringBell({
      kind: "approved",
      title: `Godkendt af kunden: ${name}`,
      text: `${who} har godkendt touren.${open ? ` ${open} åben${open === 1 ? "" : "e"} rettelse${open === 1 ? "" : "r"}.` : ""}`,
      href: `/arpo/tour-lab/${slug}/rediger?fane=feedback`,
      tourSlug: slug,
    });
    await notifyTeam({
      dealId: tour.dealId,
      subject: `Godkendt af kunden: ${name}`,
      text: `${who} har godkendt touren "${tour.name}".${open ? `\n\nDer er stadig ${open} åben${open === 1 ? "" : "e"} rettelse${open === 1 ? "" : "r"} fra kunden.` : ""}\n\nSe den i editoren: ${getAppBaseUrl()}/arpo/tour-lab/${slug}/rediger`,
    });
    // Then out it goes by itself: published, Live, the welcome mail (after the answer - it takes a while).
    after(() => goLiveAfterApproval(slug).catch((err) => console.error("[auto-live]", slug, err)));
  }
  return { already: false };
}

/* ----- "Send samlet til gennemgang": several tours for the same customer in one mail ----- */

type BatchTour = {
  slug: string;
  name: string;
  reviewToken: string | null;
  reviewSentAt: Date | null;
  reviewApprovedAt: Date | null;
  reviewBatch: string | null;
  liveVersion: number | null;
  reviewEmail: string | null;
  reviewName: string | null;
  reviewEmail2: string | null;
  reviewName2: string | null;
  deal: { id: string; companyName: string; displayName: string | null; contactName: string | null; contactEmail: string | null; contractProducts: unknown; filmingActualMinutes: number | null; branches: { id: string }[] } | null;
};

const batchSelect = {
  slug: true, name: true, reviewToken: true, reviewSentAt: true, reviewApprovedAt: true, reviewBatch: true, liveVersion: true,
  reviewEmail: true, reviewName: true, reviewEmail2: true, reviewName2: true,
  deal: { select: { id: true, companyName: true, displayName: true, contactName: true, contactEmail: true, contractProducts: true, filmingActualMinutes: true, branches: { select: { id: true } } } },
} as const;

/** What each tour is called in the mail: the customer (the center), or the tour's own name when one customer has several. */
function batchNames(tours: BatchTour[]): Map<string, string> {
  const byDeal = new Map<string, number>();
  for (const t of tours) byDeal.set(t.deal!.id, (byDeal.get(t.deal!.id) ?? 0) + 1);
  return new Map(tours.map((t) => [t.slug, byDeal.get(t.deal!.id)! > 1 ? t.name : dealName(t.deal!)]));
}

/** The second people on the tours (other than the main recipient) - each with the tours they are on. */
function secondRecipients(tours: BatchTour[], main: string): { email: string; name: string | null; slugs: Set<string> }[] {
  const out = new Map<string, { email: string; name: string | null; slugs: Set<string> }>();
  for (const t of tours) {
    if (!t.reviewEmail2 || !EMAIL.test(t.reviewEmail2)) continue;
    const e = normalizeEmail(t.reviewEmail2);
    if (e === main) continue;
    const r = out.get(e) ?? { email: e, name: t.reviewName2, slugs: new Set<string>() };
    r.slugs.add(t.slug);
    out.set(e, r);
  }
  return [...out.values()];
}

async function mailSender() {
  const sender = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: WELCOME_MAIL_SENDER } });
  const canSend = Boolean(sender) || resendReady();
  if (!canSend && process.env.NODE_ENV === "production") throw new Error(`Ingen mail-afsender: sæt RESEND_API_KEY i Vercel, eller forbind Gmail for ${WELCOME_MAIL_SENDER} under Indstillinger → E-mail.`);
  return { sender, canSend };
}

/**
 * "Send samlet til gennemgang" (or its reminder): one mail to the customer with every chosen tour and a button for
 * each, the customer page opened for all their deals, and the tours tied together so reminders and "rettelser lavet"
 * go out as one mail too. All tours must go to the same person. Approval stays per tour. A reminder only lists the
 * tours not yet approved.
 */
export async function sendBatchReviewMail(slugs: string[], actor: { id: string; name: string }, reminder: boolean): Promise<{ to: string; count: number }> {
  if (!REVIEW_BATCH_TEXT_APPROVED) throw new Error("Teksten til den samlede mail venter på godkendelse - send dem hver for sig indtil da.");
  const unique = [...new Set(slugs.map(String))].slice(0, 30);
  const found = (await prisma.tour.findMany({ where: { slug: { in: unique } }, select: batchSelect })) as unknown as BatchTour[];
  if (found.length !== unique.length) throw new Error("En af tourene findes ikke.");
  const noDeal = found.find((t) => !t.deal);
  if (noDeal) throw new Error(`"${noDeal.name}" er ikke koblet til en kunde i Arpo.`);
  let tours = found;
  if (reminder) {
    tours = found.filter((t) => t.reviewToken && t.reviewSentAt && !t.reviewApprovedAt);
    if (!tours.length) throw new Error("Alle tourene er godkendt - der er intet at minde om.");
  } else {
    if (tours.length < 2) throw new Error("Vælg mindst to tours - én tour sendes fra dens egen side.");
    const live = tours.find((t) => t.liveVersion != null);
    if (live) throw new Error(`"${live.name}" er allerede live.`);
    const approved = tours.find((t) => t.reviewApprovedAt);
    if (approved) throw new Error(`"${approved.name}" er godkendt. En admin skal genåbne den, før den kan sendes igen.`);
    for (const t of tours) if ((await filmingTime(t.deal!)).minutes == null) throw new Error(`Udfyld filmtiden for ${dealName(t.deal!)} først - så kan touren gå live af sig selv, når kunden godkender.`);
    for (const t of tours) {
      const people = await peopleReviewProblem(t.slug, t.name);
      if (people) throw new Error(people);
    }
  }
  // One person gets the one mail: every tour must go to the same e-mail.
  const whos = tours.map((t) => ({ t, who: reviewRecipient(t, t.deal!) }));
  const none = whos.find((w) => !w.who);
  if (none) throw new Error(`${dealName(none.t.deal!)} har ingen kontakt-e-mail - tilføj den på dealen først.`);
  const main = whos[0].who!;
  const other = whos.find((w) => w.who!.email !== main.email);
  if (other) throw new Error(`Tourene går til forskellige modtagere (${main.email} og ${other.who!.email}) - vælg samme modtager på dem, eller send dem hver for sig.`);
  if (!EMAIL.test(main.email)) throw new Error(`E-mailen ser forkert ud (${main.email}).`);
  const { sender, canSend } = await mailSender();

  const tokens = new Map(tours.map((t) => [t.slug, t.reviewToken ?? randomBytes(12).toString("base64url")]));
  const names = batchNames(tours);
  const language = parseContractProducts(tours[0].deal!.contractProducts as never)?.language === "en" ? "en" : "da";
  const kind = reminder ? "review_reminder" : "review";

  /** One person: their customer page opened for every deal they get, and the one mail listing their tours. */
  const deliver = async (to: string, name: string | null, mine: BatchTour[]): Promise<string[]> => {
    const existing = await prisma.customerAccount.findUnique({ where: { email: to }, select: { id: true } });
    const account = existing ?? (await prisma.customerAccount.create({ data: { email: to, name: name?.trim() || null, invitedByName: actor.name }, select: { id: true } }));
    const opened: string[] = [];
    for (const t of mine) {
      const deal = t.deal!;
      const had = await prisma.customerAccountDeal.findUnique({ where: { accountId_dealId: { accountId: account.id, dealId: deal.id } }, select: { dealId: true } });
      // The deal's own contact is the owner; anyone else may look, write notes and approve - never more.
      const access = normalizeEmail(to) === normalizeEmail(deal.contactEmail ?? "") ? { role: "OWNER" as const, canApprove: true } : { role: "STAFF" as const, canApprove: true };
      for (const id of [deal.id, ...deal.branches.map((b) => b.id)]) {
        await prisma.customerAccountDeal.upsert({ where: { accountId_dealId: { accountId: account.id, dealId: id } }, create: { accountId: account.id, dealId: id, ...access }, update: {} });
      }
      if (!had) opened.push(deal.id);
    }
    const mail = buildBatchReviewMail({
      contactName: name,
      tours: mine.map((t) => ({ name: names.get(t.slug)!, link: reviewUrl(tokens.get(t.slug)!, getAppBaseUrl(), t.slug) })),
      portal: { link: await welcomeLoginLink(account.id), days: WELCOME_DAYS },
      reminder,
      language,
    });
    const deals = [...new Set(mine.map((t) => t.deal!.id))];
    if (canSend) {
      try {
        await sendSystemMail(sender, { to: [to], subject: mail.subject, bodyText: mail.bodyText, bodyHtml: mail.bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
      } catch (err) {
        const error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        await prisma.systemMail.createMany({ data: deals.map((dealId) => ({ dealId, accountId: account.id, kind, to, subject: mail.subject, error })) }).catch(() => {});
        throw err;
      }
    } else {
      console.log(`[samlet gennemgang] Mail til ${to}: ${mail.subject}\n${mail.bodyText}`);
    }
    await prisma.systemMail.createMany({ data: deals.map((dealId) => ({ dealId, accountId: account.id, kind, to, subject: mail.subject })) }).catch(() => {});
    for (const dealId of opened) await prisma.note.create({ data: { dealId, authorId: actor.id, kind: "MANUAL", body: `Kundesiden åbnet for ${to} med den samlede mail om gennemgang af tourene.` } }).catch(() => {});
    return opened;
  };

  const opened = await deliver(main.email, main.name ?? null, tours);
  const sentTo = [main.email];
  for (const s of secondRecipients(tours, main.email)) {
    await deliver(s.email, s.name, tours.filter((t) => s.slugs.has(t.slug))).then(
      () => sentTo.push(s.email),
      (err) => console.error("samlet gennemgang til modtager 2", err),
    );
  }

  const now = new Date();
  const batch = reminder ? (tours[0].reviewBatch ?? randomBytes(9).toString("base64url")) : randomBytes(9).toString("base64url");
  for (const t of tours) {
    await prisma.tour.update({
      where: { slug: t.slug },
      data: reminder
        ? { reviewToken: tokens.get(t.slug), reviewBatch: batch, reviewRemindedAt: now, reviewReminders: { increment: 1 } }
        : { reviewToken: tokens.get(t.slug), reviewBatch: batch, reviewSentAt: now, reviewApprovedAt: null, reviewApprovedBy: null, reviewFirstSeenAt: null, reviewLastSeenAt: null, reviewSeen: 0 },
    });
  }
  const to = sentTo.join(" og ");
  for (const dealId of new Set(tours.map((t) => t.deal!.id))) {
    const deal = tours.find((t) => t.deal!.id === dealId)!.deal!;
    await logActivity({ type: "DEAL_UPDATED", message: `${reminder ? "Samlet påmindelse om gennemgang" : `Tour sendt til gennemgang (samlet mail med ${tours.length} tours)`}${opened.includes(dealId) ? " (kundesiden åbnet)" : ""} til ${to}: ${dealName(deal)}`, actorId: actor.id, dealId });
    if (!reminder) {
      const moved = await prisma.deal.updateMany({ where: { id: dealId, stage: { in: ["CONTRACT_SIGNED", "FILMING_BOOKED", "FILMED"] } }, data: { stage: "REVIEW" } });
      if (moved.count) {
        await prisma.deal.updateMany({ where: { id: dealId, filmedAt: null }, data: { filmedAt: now } });
        await logActivity({ type: "DEAL_STAGE_REVIEW", message: `${dealName(deal)} er til gennemgang inden live`, actorId: actor.id, dealId });
      }
    }
  }
  return { to, count: tours.length };
}

/**
 * "Jeres rettelser er lavet" for tours sent together: waits until no tour in the batch (still out for review) has an
 * open correction, then one mail with what was corrected on each. Null when no mail was due.
 */
async function sendBatchFixesDoneMail(batch: string, actor: { id: string; name: string }): Promise<string | null> {
  const tours = ((await prisma.tour.findMany({ where: { reviewBatch: batch, reviewSentAt: { not: null }, reviewApprovedAt: null, reviewToken: { not: null } }, select: batchSelect })) as unknown as BatchTour[]).filter((t) => t.deal);
  if (!tours.length) return null;
  const slugs = tours.map((t) => t.slug);
  if (await prisma.tourFeedback.count({ where: { tourSlug: { in: slugs }, status: "open" } })) return null;
  const fixes = await prisma.tourFeedback.findMany({ where: { tourSlug: { in: slugs }, status: "done", reportedAt: null }, orderBy: { createdAt: "asc" }, take: 100, select: { id: true, text: true, tourSlug: true } });
  if (!fixes.length) return null;
  const main = reviewRecipient(tours[0], tours[0].deal!);
  if (!main || !EMAIL.test(main.email)) return null;
  const { sender, canSend } = await mailSender();
  // Marked as told first, so it never goes twice (a failed send puts them back).
  const ids = fixes.map((f) => f.id);
  const claimed = await prisma.tourFeedback.updateMany({ where: { id: { in: ids }, reportedAt: null }, data: { reportedAt: new Date() } });
  if (claimed.count !== ids.length) return null;
  const names = batchNames(tours);
  const language = parseContractProducts(tours[0].deal!.contractProducts as never)?.language === "en" ? "en" : "da";
  const send = async (to: string, name: string | null, mine: BatchTour[]) => {
    const withFixes = mine.filter((t) => fixes.some((f) => f.tourSlug === t.slug));
    if (!withFixes.length) return;
    const mail = buildBatchFixesDoneMail({
      contactName: name,
      tours: withFixes.map((t) => ({ name: names.get(t.slug)!, link: reviewUrl(t.reviewToken!, getAppBaseUrl(), t.slug), fixes: fixes.filter((f) => f.tourSlug === t.slug).map((f) => f.text) })),
      language,
    });
    const deals = [...new Set(withFixes.map((t) => t.deal!.id))];
    try {
      if (canSend) await sendSystemMail(sender, { to: [to], subject: mail.subject, bodyText: mail.bodyText, bodyHtml: mail.bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
      else console.log(`[rettelser lavet, samlet] Mail til ${to}: ${mail.subject}\n${mail.bodyText}`);
    } catch (err) {
      await prisma.systemMail.createMany({ data: deals.map((dealId) => ({ dealId, kind: "review_fixed", to, subject: mail.subject, error: (err instanceof Error ? err.message : String(err)).slice(0, 300) })) }).catch(() => {});
      throw err;
    }
    await prisma.systemMail.createMany({ data: deals.map((dealId) => ({ dealId, kind: "review_fixed", to, subject: mail.subject })) }).catch(() => {});
  };
  try {
    await send(main.email, main.name ?? null, tours);
  } catch (err) {
    await prisma.tourFeedback.updateMany({ where: { id: { in: ids } }, data: { reportedAt: null } }).catch(() => {});
    throw err;
  }
  const sentTo = [main.email];
  for (const s of secondRecipients(tours, main.email)) {
    await send(s.email, s.name, tours.filter((t) => s.slugs.has(t.slug))).then(
      () => sentTo.push(s.email),
      (err) => console.error("rettelser lavet, samlet, modtager 2", err),
    );
  }
  const to = sentTo.join(" og ");
  for (const dealId of new Set(tours.filter((t) => fixes.some((f) => f.tourSlug === t.slug)).map((t) => t.deal!.id))) {
    const deal = tours.find((t) => t.deal!.id === dealId)!.deal!;
    await logActivity({ type: "DEAL_UPDATED", message: `Rettelser lavet - samlet mail sendt til ${to}: ${dealName(deal)}`, actorId: actor.id, dealId });
  }
  return to;
}
