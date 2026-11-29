"use client";

import { useState } from "react";
import { stageLabels, stageOrder } from "@/lib/labels";

/** "torsdag 3. december kl. 10.00" (wall-clock-as-UTC, like all meeting times). */
const meetingText = (iso: string) => new Intl.DateTimeFormat("da-DK", { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }).format(new Date(iso));

export function StageFields({
  initialStage,
  meetingDateIso,
  latestMeetingIso,
}: {
  initialStage: string;
  meetingDateIso: string | null;
  /** The meeting booked at the top: the next one to come, else the last held. */
  latestMeetingIso: string | null;
}) {
  const [stage, setStage] = useState(initialStage);

  const meetingStageIndex = stageOrder.indexOf("MEETING_BOOKED");
  const currentStageIndex = stageOrder.indexOf(stage as (typeof stageOrder)[number]);
  const showMeetingDate = stage === "MEETING_BOOKED" || currentStageIndex > meetingStageIndex || Boolean(meetingDateIso) || Boolean(latestMeetingIso);

  return (
    <>
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Stadie</label>
        <select
          name="stage"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          {Object.entries(stageLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {stage === "LOST" && initialStage !== "LOST" && (
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Hvorfor er dealen tabt? *
          </label>
          <textarea
            name="lostReason"
            required
            rows={2}
            autoFocus
            placeholder="Gemmes som en note på dealen"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {showMeetingDate && (
        <div>
          <label className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Mødedato</label>
          {/* Read only: meetings are booked and moved with "Book møde" at the top - this shows the one booked there. */}
          <div className="mt-1 flex min-h-[38px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {latestMeetingIso ? <span className="first-letter:uppercase">{meetingText(latestMeetingIso)}</span> : <span className="text-slate-400">Intet møde booket</span>}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Bookes og flyttes med Book møde øverst på dealen.</p>
        </div>
      )}
      {stage === "MEETING_BOOKED" && !latestMeetingIso && initialStage !== "MEETING_BOOKED" && (
        <p className="text-[12px] text-amber-700 sm:col-span-2">Book mødet med Book møde øverst - så kommer dealen selv i Møde booket.</p>
      )}
    </>
  );
}
