/* The site texts' formatting as XML tags DeepL keeps, and back (lib/deepl.ts). Separate so it can be tested. */

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unesc = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Our formatting as tags DeepL keeps. */
export function toXml(text: string): { xml: string; links: string[] } {
  const links: string[] = [];
  let s = esc(text);
  s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, t: string, u: string) => `<a i="${links.push(unesc(u)) - 1}">${t}</a>`);
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
  s = s.replace(/\{(\w+)\}/g, "<x>{$1}</x>");
  s = s.replace(/\n/g, "<br/>");
  return { xml: s, links };
}

/** And back again. */
export function fromXml(xml: string, links: string[]): string {
  let s = xml.replace(/<br\s*\/>/g, "\n");
  s = s.replace(/<x>\s*(\{\w+\})\s*<\/x>/g, "$1");
  s = s.replace(/<b>([\s\S]*?)<\/b>/g, "**$1**").replace(/<i>([\s\S]*?)<\/i>/g, "*$1*");
  s = s.replace(/<a i="(\d+)">([\s\S]*?)<\/a>/g, (_m, i: string, t: string) => (links[Number(i)] ? `[${t}](${esc(links[Number(i)])})` : t));
  // Anything else tag-like DeepL may have added is dropped.
  s = s.replace(/<\/?[a-z][^>]*>/gi, "");
  return unesc(s);
}

