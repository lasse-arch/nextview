import "server-only";
import { getCurrentUser } from "@/lib/auth";

/** The Website-builder is for admins while it is being built: every page, action and route asks this on the server. */
export async function guardSiteAdmin() {
  const user = await getCurrentUser();
  return user && user.role === "ADMIN" ? user : null;
}
