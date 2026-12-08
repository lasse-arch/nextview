import type { Block } from "./schema";

/* Jobopslag (blocks/Jobs.astro) and their Google Jobs data (layouts/Base.astro). */

type Job = Extract<Block, { type: "jobs" }>["items"][number];

export const EMPLOYMENT: Record<Job["employment"], { label: string; schema: string }> = {
  fuldtid: { label: "Fuldtid", schema: "FULL_TIME" },
  deltid: { label: "Deltid", schema: "PART_TIME" },
  elev: { label: "Elev eller lærling", schema: "INTERN" },
  praktik: { label: "Praktik", schema: "INTERN" },
  fritid: { label: "Fritidsjob", schema: "PART_TIME" },
  vikar: { label: "Vikariat", schema: "TEMPORARY" },
};

/** Still open when the site is built: no deadline, or the deadline is today or later (Danish date). */
export function jobOpen(j: Pick<Job, "deadline">, now = new Date()): boolean {
  if (!j.deadline) return true;
  const today = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
  return j.deadline >= today;
}

/** JobPosting for each open position with a posted date (Google wants datePosted). */
export function jobPostings(
  items: Job[],
  org: { "@id": string },
  address: { street?: string; zip?: string; city?: string } | undefined,
  plain: (s: string) => string,
  now = new Date()
): object[] {
  return items
    .filter((j) => j.posted && jobOpen(j, now))
    .map((j) => ({
      "@type": "JobPosting",
      title: j.title,
      description: plain(j.body),
      datePosted: j.posted,
      ...(j.deadline ? { validThrough: `${j.deadline}T23:59:59+01:00` } : {}),
      employmentType: EMPLOYMENT[j.employment].schema,
      hiringOrganization: org,
      ...(address?.city
        ? { jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", ...(address.street ? { streetAddress: address.street } : {}), ...(address.zip ? { postalCode: address.zip } : {}), addressLocality: j.place || address.city, addressCountry: "DK" } } }
        : {}),
    }));
}
