import Link from "next/link";
import { redirect } from "next/navigation";
import { guardSiteAdmin } from "@/lib/sites/access";
import { siteProfiles } from "@/lib/sites/profiles-db";
import { ProfilesEditor } from "./profiles-editor";

export const metadata = { title: "Brancheprofiler" };

/*
 * Hjemmesider -> Brancher: the branch profiles every new site can start from
 * (lib/sites/profiles.ts), edited here without new code - the same way as
 * the tour playbook. After each customer we update the profile with what we
 * learned, so the second site in a branch is faster and better. Admins only.
 */
export default async function ProfilesPage() {
  if (!(await guardSiteAdmin())) redirect("/arpo");
  const profiles = await siteProfiles();
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <div>
        <Link href="/arpo/hjemmesider" className="text-sm text-slate-500 hover:text-slate-900">
          ← Hjemmesider
        </Link>
        <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-slate-900">Brancheprofiler</h1>
        <p className="mt-1 text-sm text-slate-600">Startviden, ikke skabeloner. En profil giver et hurtigt og godt første udkast: hovedhandlingen, de sider der vinder i Google, forsidens rækkefølge på mobil, schema-typen, branchens krav og det ekstra, vi skal have fra kunden. Opdatér profilen efter hver kunde med det, vi har lært.</p>
      </div>
      <ProfilesEditor profiles={profiles} />
    </div>
  );
}
