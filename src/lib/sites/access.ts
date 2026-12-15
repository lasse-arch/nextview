import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { teamCan } from "@/lib/team-roles";

/** The Website-builder is for admins while it is being built: every page, action and route asks this on the server. */
export async function guardSiteAdmin() {
  const user = await getCurrentUser();
  return user && user.role === "ADMIN" ? user : null;
}

/**
 * Looking at a site's preview (the draft, a version, their pictures and files) - read-only: admins and the sellers, so
 * they can show a customer their site. Editing, publishing, the test form and the helper stay with guardSiteAdmin.
 */
export async function guardSitePreview() {
  const user = await getCurrentUser();
  return user && (user.role === "ADMIN" || teamCan(user, "sales")) ? user : null;
}
