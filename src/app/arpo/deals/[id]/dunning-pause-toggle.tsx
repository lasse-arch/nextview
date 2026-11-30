"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDunningPaused } from "@/lib/actions/deals";
import { useToast } from "@/components/toast";

/** Betalingspåmindelser on or paused for this customer (e.g. a payment plan agreed). */
export function DunningPauseToggle({ dealId, paused }: { dealId: string; paused: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const showToast = useToast();
  return (
    <label className="mt-3 flex items-start gap-2 text-sm">
      <input
        type="checkbox"
        checked={!paused}
        disabled={pending}
        onChange={(e) =>
          start(async () => {
            const r = await setDunningPaused(dealId, !e.target.checked);
            if (!r.ok) showToast(r.error);
            router.refresh();
          })
        }
        className="mt-0.5 h-4 w-4"
      />
      <span>
        <span className="font-medium text-slate-800">Automatiske betalingspåmindelser</span>
        <span className="block text-xs text-slate-500">Påmindelse 7 dage efter forfald, to rykkere fra Dinero og en sidste påmindelse. Slå fra, fx hvis I har aftalt en afdragsordning.</span>
      </span>
    </label>
  );
}
