/** Words in a note that mean the company mentions a virtual tour of some kind ("Nævner virtuel rundvisning"). */
export const TOUR_WORDS = ["rundvisning", "rundtur", "360", "virtuel", "virtual tour"];

/** A Prisma filter for deals with a note that mentions a virtual tour. */
export function mentionsTourWhere() {
  return { some: { OR: TOUR_WORDS.map((w) => ({ body: { contains: w, mode: "insensitive" as const } })) } };
}
