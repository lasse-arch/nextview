/*
 * The small text format the content uses - from an AI or a customer, so it is
 * escaped first and only these become HTML: blank line = new paragraph,
 * "- " lines = a list, **fed**, *kursiv* and [tekst](link) where the link
 * passes the same check as every other link (https, a path, tel:, mailto:).
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const SAFE = /^(https:\/\/|\/(?!\/)|#|tel:\+?[\d\s-]+$|mailto:[^\s<>"]+$)/i;

/** One line: bold, italic and links - escaped. */
export function inline(src: string): string {
  let s = esc(src);
  s = s.replace(/\[([^\]]{1,200})\]\(([^)\s]{1,500})\)/g, (_m, label: string, href: string) => {
    const raw = href.replace(/&amp;/g, "&");
    if (!SAFE.test(raw)) return label;
    const ext = raw.startsWith("https://");
    return `<a href="${esc(raw)}"${ext ? ' rel="noopener" target="_blank"' : ""}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return s;
}

/** Several paragraphs and lists. */
export function rich(src: string): string {
  return src
    .trim()
    .split(/\n\s*\n/)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length && lines.every((l) => /^[-•]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^[-•]\s+/, ""))}</li>`).join("")}</ul>`;
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    })
    .join("");
}

/** Plain text (for meta tags, JSON-LD and llms.txt): the markup removed. */
export function plain(src: string): string {
  return src.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*?([^*]+)\*\*?/g, "$1").replace(/\s+/g, " ").trim();
}
