import type { APIRoute } from "astro";
import { ctx, pathOf } from "../site";
import { plain } from "../richtext";

/*
 * llms.txt (llmstxt.org): the business and its pages in plain text, so
 * ChatGPT, Claude, Perplexity and the rest can answer questions about it
 * correctly. Made from the same content as the pages - nothing extra to keep.
 */
export const GET: APIRoute = (context) => {
  const { SITE_URL, site } = ctx(context);
  const b = site.business;
  const lines = [`# ${b.name}`, "", `> ${plain(b.about)}`, ""];
  const contact = [b.phone && `Telefon: ${b.phone}`, b.email && `E-mail: ${b.email}`, b.address && `Adresse: ${b.address.street}, ${b.address.zip} ${b.address.city}`, b.cvr && `CVR: ${b.cvr}`].filter(Boolean);
  if (contact.length) lines.push(...contact.map((c) => `- ${c}`), "");
  if (b.facts.length) lines.push("## Fakta", "", ...b.facts.map((f) => `- ${plain(f)}`), "");
  lines.push("## Sider", "");
  for (const p of site.pages.filter((x) => !x.noindex)) lines.push(`- [${p.nav?.label ?? p.title}](${SITE_URL}${pathOf(p)}): ${plain(p.description)}`);
  const faq = site.pages.flatMap((p) => p.blocks.flatMap((x) => (x.type === "faq" ? x.items : [])));
  if (faq.length) {
    lines.push("", "## Spørgsmål og svar", "");
    const seen = new Set<string>();
    for (const i of faq) if (!seen.has(i.q)) (seen.add(i.q), lines.push(`### ${plain(i.q)}`, "", plain(i.a), ""));
  }
  return new Response(lines.join("\n").trim() + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
};
