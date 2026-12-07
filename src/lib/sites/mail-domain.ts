import "server-only";
import { resendReady } from "@/lib/system-mail";

/*
 * A school's own domain at Resend, so the mails to its families can come
 * from its own address (kontor@aabaek.dk) - lib/sites/family-mail.ts uses it
 * only once Resend says "verified". Adding it gives the DNS records (SPF,
 * DKIM) to put on the domain; the school's normal mail is not touched.
 * Needs a Resend key that may manage domains (full access). Never logs the key.
 */

export type DnsRecord = { record: string; name: string; type: string; value: string; priority?: number; status: string };
export type MailDomain = { id: string; name: string; status: string; records: DnsRecord[] };

const API = "https://api.resend.com/domains";
const headers = () => ({ Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" });

async function call(url: string, init: RequestInit = {}): Promise<MailDomain> {
  if (!resendReady()) throw new Error("Resend er ikke sat op (RESEND_API_KEY i Vercel).");
  const res = await fetch(url, { ...init, headers: headers(), signal: AbortSignal.timeout(20_000) });
  const body = (await res.json().catch(() => null)) as (Partial<MailDomain> & { message?: string }) | null;
  if (!res.ok || !body?.id) throw new Error(`Resend: ${body?.message ?? `fejl ${res.status}`}`);
  return { id: body.id, name: body.name ?? "", status: body.status ?? "not_started", records: Array.isArray(body.records) ? body.records : [] };
}

/** The domain of an address, e.g. "aabaek.dk" of "kontor@aabaek.dk". */
export const domainOf = (address: string) => address.split("@")[1]?.toLowerCase() ?? "";

export const addMailDomain = (name: string) => call(API, { method: "POST", body: JSON.stringify({ name, region: "eu-west-1" }) });
export const getMailDomain = (id: string) => call(`${API}/${encodeURIComponent(id)}`);
/** Asks Resend to look at the DNS again (after the records were put on). */
export async function verifyMailDomain(id: string): Promise<MailDomain> {
  await fetch(`${API}/${encodeURIComponent(id)}/verify`, { method: "POST", headers: headers(), signal: AbortSignal.timeout(20_000) }).catch(() => null);
  return getMailDomain(id);
}
