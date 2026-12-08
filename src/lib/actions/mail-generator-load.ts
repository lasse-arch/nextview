"use server";

import { requireTeam } from "@/lib/auth";
import { mailGeneratorData } from "@/lib/mail-generator-data";

/** "Send mail" on the call list: what the mail generator needs, for the seller asking (sales only). */
export async function loadMailGenerator() {
  const user = await requireTeam("sales");
  return mailGeneratorData(user);
}
