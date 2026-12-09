import Anthropic from "@anthropic-ai/sdk";

/** What went wrong with a call to nextviewAI, said so the team can act on it (never a key or a prompt). */
export function aiError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "nextviewAI-nøglen virker ikke længere.";
  if (err instanceof Anthropic.RateLimitError) return "nextviewAI har travlt lige nu. Prøv igen om et minut.";
  if (err instanceof Anthropic.APIUserAbortError || (err instanceof Error && /abort|timed? ?out/i.test(err.name + err.message)))
    return "nextviewAI nåede ikke at blive færdig i tide. Prøv igen, gerne med en kortere idé.";
  if (err instanceof Anthropic.APIError && (err.status === 529 || (err.status ?? 0) >= 500)) return "nextviewAI er overbelastet lige nu. Prøv igen om lidt.";
  const why = err instanceof Error ? err.message : String(err);
  return `Kunne ikke få fat i nextviewAI (${why.replace(/\s+/g, " ").slice(0, 200)}).`;
}
