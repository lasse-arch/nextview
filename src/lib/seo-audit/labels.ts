import type { Area, Severity } from "@/lib/seo-audit/checks";

/** The words for the analysis - shared by the report page, the PDF and /kunde (no server imports, so client code can use it too). */
export const AREA_NAMES: Record<Area, string> = { seo: "SEO", geo: "AI-synlighed", tech: "Teknik", content: "Indhold" };
export const SEVERITY_NAMES: Record<Severity, string> = { high: "Vigtigt", medium: "Bør rettes", low: "Lille ting" };
export const PRIORITY_NAMES: Record<1 | 2 | 3, string> = { 1: "Gør det nu", 2: "Snart", 3: "Når der er tid" };
export const scoreTone = (n: number) => (n >= 80 ? "good" : n >= 55 ? "ok" : "bad");
