"use client";

import { useState, useTransition } from "react";
import { startViewAs } from "@/lib/actions/view-as";

/** "Se som Gustav" (admins): Arpo as they see it - only looking, for an hour. Opens as a whole new page load. */
export function ViewAsButton({ userId, name }: { userId: string; name: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await startViewAs(userId);
            if (r.ok) window.location.assign(r.home);
            else setError(r.error);
          })
        }
        title="Se Arpo, som de ser det - kun visning, i en time"
        className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
      >
        Se som {name}
      </button>
      {error && <span className="text-[11px] text-red-600">{error}</span>}
    </>
  );
}
