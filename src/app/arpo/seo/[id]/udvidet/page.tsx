import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

/** Old links to "Udvidet": it is part of the report now (one analysis), at #dybden. */
export default async function DeepPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/arpo");
  const { id } = await params;
  redirect(`/arpo/seo/${encodeURIComponent(String(id))}#dybden`);
}
