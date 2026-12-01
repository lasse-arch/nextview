import "server-only";
import { prisma } from "@/lib/db";
import { getAppBaseUrl } from "@/lib/email-oauth";
import { LOGIN_MAIL_FROM } from "@/lib/customer-login";
import { resendReady, sendSystemMail } from "@/lib/system-mail";

/*
 * The welcome mail with a new Google account's first password (approved by Lasse 2026-12-01), sent to the person's own
 * (private) e-mail only, never to the new account. The password works only until they choose their own at the first
 * login. Sent from info@ - a real address people can answer (noreply@ lands in spam more often, e.g. at Outlook/live.dk),
 * through Resend (or Gmail). Never logged.
 */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function welcomeMailText(firstName: string, workEmail: string, password: string, filmer: boolean) {
  const subject = "Velkommen til Nextview360 – din arbejdskonto er klar";
  const lines = [
    `Hej ${firstName}`,
    "Velkommen til Nextview360! Din arbejdskonto hos Google er klar:",
    `E-mail: ${workEmail}\nMidlertidig adgangskode: ${password}`,
    "1. Log ind på https://mail.google.com med den. Google beder dig vælge din egen adgangskode første gang. Den midlertidige virker kun, til du har gjort det.",
    `2. Bagefter logger du ind i Arpo på ${getAppBaseUrl().replace(/\/+$/, "")}/login med "Log ind med Google". Her finder du ${filmer ? "dine timer, ferie og, som filmer, dine optagelser og hvornår du er ledig" : "dine timer og ferie"}.`,
    "Slet gerne denne mail, når du er logget ind.",
  ];
  const bodyText = `${lines.join("\n\n")}\n\nVenlig hilsen\nNextview360`;
  const bodyHtml = `<div style="font-family:-apple-system,Segoe UI,Arial,sans-serif;font-size:15px;line-height:1.5;color:#1d1d1f;max-width:520px">
${lines.map((l) => `<p>${esc(l).replace(/\n/g, "<br>")}</p>`).join("\n")}
<p>Venlig hilsen<br>Nextview360</p>
</div>`;
  return { subject, bodyText, bodyHtml };
}

/** Sends it. Throws when no sender is set up or the send fails - the caller still shows the password on the screen. */
export async function sendWelcomeMail(to: string, firstName: string, workEmail: string, password: string, filmer: boolean): Promise<void> {
  const { subject, bodyText, bodyHtml } = welcomeMailText(firstName, workEmail, password, filmer);
  const sender = await prisma.emailAccount.findFirst({ where: { provider: "GOOGLE", email: LOGIN_MAIL_FROM } });
  if (!sender && !resendReady()) throw new Error("Ingen mail-afsender sat op.");
  await sendSystemMail(sender, { to: [to], subject, bodyText, bodyHtml, fromName: "Nextview360", fromAddress: LOGIN_MAIL_FROM, gmailFromAddress: LOGIN_MAIL_FROM, replyTo: LOGIN_MAIL_FROM });
}

/** Is this person a filmer (main or extra role)? Then the mail mentions their filmings and availability. */
export const isFilmer = (u: { role: string; extraRoles?: string[] | null }) => u.role === "FILMER" || Boolean(u.extraRoles?.includes("FILMER"));

/** Welcome mail to their own e-mail: "Sendt til …" or why not - never fails the account itself. */
export async function welcomeMailNote(to: string | null, firstName: string, workEmail: string, password: string, filmer: boolean): Promise<string> {
  if (!to || to.toLowerCase() === workEmail.toLowerCase()) return "Der er ingen privat e-mail på dem, så velkomstmailen er ikke sendt - giv dem koden selv.";
  try {
    await sendWelcomeMail(to, firstName, workEmail, password, filmer);
    return `Velkomstmailen med koden er sendt til ${to}.`;
  } catch (err) {
    console.error("[workspace-mail] velkomstmailen kunne ikke sendes", err instanceof Error ? err.message : "fejl");
    return "Velkomstmailen kunne ikke sendes - giv dem koden selv.";
  }
}
