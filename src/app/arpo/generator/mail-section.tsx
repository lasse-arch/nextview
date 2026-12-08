import { getCurrentUser } from "@/lib/auth";
import { mailGeneratorData } from "@/lib/mail-generator-data";
import { MailGeneratorClient } from "../mailgenerator/mail-generator-client";

/*
 * Salg → Generator → Mail: a mail from a few lines - after a meeting, a first
 * mail, an offer - with the price and tours to look at, written the way the
 * team writes (see src/lib/actions/sales-mail.ts). A deal is optional.
 */
export async function MailSection({ user }: { user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>> }) {
  return <MailGeneratorClient {...await mailGeneratorData(user)} />;
}
