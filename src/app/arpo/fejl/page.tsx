import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { serverErrors } from "@/lib/server-errors";

export const metadata = { title: "Fejl" };

/** The last server errors (lib/server-errors.ts) - what a "Fejlkode" on the error page was. Admins only. */
export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ kode?: string }> }) {
  const user = await requireUser();
  if (user.role !== "ADMIN") notFound();
  const { kode } = await searchParams;
  const all = await serverErrors();
  const list = kode ? all.filter((e) => e.digest === kode) : all;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold text-slate-900">{kode ? `Fejlkode ${kode}` : "Seneste fejl"}</h1>
      {kode && !list.length && <p className="text-sm text-slate-500">Den fejlkode er ikke gemt (kun fejl efter i dag, og de 30 nyeste).</p>}
      {list.map((e, i) => (
        <div key={i} className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">
            {new Date(e.at).toLocaleString("da-DK", { timeZone: "Europe/Copenhagen" })} - {e.path} - {e.route} {e.digest ? `- ${e.digest}` : ""}
          </p>
          <p className="mt-1 font-medium text-slate-900">{e.message}</p>
          <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] text-slate-500">{e.stack}</pre>
        </div>
      ))}
    </div>
  );
}
