"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { liftDoNotCall } from "@/lib/actions/deals";

/** The "Ring ikke" mark on a deal; an admin can lift it. */
export function DoNotCallBadge({ dealId, at, by, isAdmin }: { dealId: string; at: string; by: string | null; isAdmin: boolean }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  const when = new Date(at).toLocaleDateString("da-DK", { day: "numeric", month: "short", year: "numeric" });
  return (
    <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700" title="De vil ikke ringes op igen. Dealen kommer ikke på en ringeliste.">
      Ring ikke, {when}{by ? ` (${by})` : ""}
      {isAdmin && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (!window.confirm("Fjern Ring ikke? Gør det kun, hvis de selv har bedt om at blive ringet op.")) return;
            start(async () => {
              const r = await liftDoNotCall(dealId);
              if (!r.ok) window.alert(r.error);
              router.refresh();
            });
          }}
          className="underline hover:no-underline disabled:opacity-50"
        >
          Fjern
        </button>
      )}
    </span>
  );
}
