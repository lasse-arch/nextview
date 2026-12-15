import { supportPerWeek, type SupportRates } from "../elevstotte";
/*
 * The little the pages do in the browser: the menu on phones, the forms and
 * the consent banner. No outside script is loaded unless the visitor says yes
 * to it (Consent.astro).
 */

// The address as the visitor arrived (the campaign tags are read from this), then the tags are taken out of the
// address bar: the visitor sees the page's own address, not the ad's internal campaign name, and a shared link is clean.
// Only utm_ tags go; ad click ids (gclid, fbclid ...) stay for Google's and Meta's tags after a yes.
const ARRIVED = location.search;
{
  const q = new URLSearchParams(ARRIVED);
  const tags = [...q.keys()].filter((k) => k.toLowerCase().startsWith("utm_"));
  if (tags.length) {
    for (const k of tags) q.delete(k);
    const rest = q.toString();
    try {
      history.replaceState(history.state, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    } catch {
      /* the address stays as it was */
    }
  }
}

// Cookieless counting (only on the published site - Arpo sets data-count there - and never as a bot that says so):
// anonymous totals per page and day of what was seen and used. No cookie, nothing kept in the browser, no id.
const count = document.body.dataset.count;
const counting = Boolean(count) && !navigator.webdriver;
const send = (d: Record<string, unknown> = {}) => {
  if (counting) navigator.sendBeacon(count!, JSON.stringify({ p: location.pathname, ...d }));
};
/**
 * Where a visit came from, sent with the first page view of it only (the page before was not on this site):
 * the other site's name (no path), and the campaign tags in the address. Nothing about the visitor.
 */
const arrival = (): Record<string, unknown> => {
  let from = "";
  try {
    const r = new URL(document.referrer);
    if (r.host === location.host) return {};
    from = r.hostname;
  } catch {
    /* no page before: typed in, a bookmark or an app */
  }
  const q = new URLSearchParams(ARRIVED);
  const tag = (k: string) => q.get(k)?.slice(0, 40) || undefined;
  return { n: 1, r: from.slice(0, 100), us: tag("utm_source"), um: tag("utm_medium"), ad: q.has("gclid") || q.has("fbclid") || q.has("msclkid") || q.has("gbraid") || q.has("wbraid") ? 1 : undefined };
};
/**
 * Where the visit came from, sent with a form's message (Mini-CRM: "kilde" on the lead): known when the visit began on
 * this page (the page before was not on this site) - the other site's name, the campaign tags in the address
 * (source, medium, campaign, keyword), an ad click, and this page. A visit that came from another page of the site is
 * only known if the visitor said yes to measuring (the consent below): then the first page's source is kept in this
 * tab until it is closed (sessionStorage) - never without a yes, never anything about the visitor.
 */
const VISIT_KEY = "kilde-v1";
const visitHere = ((): Record<string, unknown> | null => {
  let from = "";
  try {
    const r = new URL(document.referrer);
    if (r.host === location.host) return null;
    from = r.hostname;
  } catch {
    /* no page before: typed in, a bookmark or an app */
  }
  const q = new URLSearchParams(ARRIVED);
  const tag = (k: string) => q.get(k)?.slice(0, 80) || undefined;
  return { r: from.slice(0, 100), us: tag("utm_source"), um: tag("utm_medium"), uc: tag("utm_campaign"), ut: tag("utm_term"), ad: q.has("gclid") || q.has("fbclid") || q.has("msclkid") || q.has("gbraid") || q.has("wbraid") ? 1 : undefined, lp: location.pathname };
})();
let keepsVisit = false;
/** Called once the visitor has said yes: the source of the visit is kept for the next pages of it. */
const keepVisit = () => {
  keepsVisit = true;
  try {
    if (visitHere) sessionStorage.setItem(VISIT_KEY, JSON.stringify(visitHere));
  } catch {
    /* not kept */
  }
};
const visitSource = (): unknown => {
  if (visitHere) return visitHere;
  if (!keepsVisit) return undefined;
  try {
    return JSON.parse(sessionStorage.getItem(VISIT_KEY) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
};

/** The block (its number on the page) an element is in. */
const blockOf = (el: Element | null) => {
  const b = el?.closest<HTMLElement>("[data-b]");
  return b?.dataset.b ? Number(b.dataset.b) : null;
};
/** Leads and contacts also go to Google/Meta as conversions - set only once the visitor has said yes (below). */
let tagged: ((event: "lead" | "contact") => void) | null = null;

/** The engine's words in the page's language (Base.astro puts them on the body; Danish if missing). */
const WORDS = (() => {
  try {
    return JSON.parse(document.body.dataset.words || "{}") as Record<string, string>;
  } catch {
    return {};
  }
})();
const w = (danish: string) => WORDS[danish] || danish;
/** Arpo answers in Danish, so on a page in another language a failed form shows the page's own message. */
const danishPage = document.documentElement.lang === "da";

// The hero's headline per search word (an ad landing page): the ad's keyword (utm_term) picks the matching title and
// lead. Read from the address only - nothing stored, nothing sent.
{
  const term = (new URLSearchParams(ARRIVED).get("utm_term") ?? "").toLowerCase().replace(/\+/g, " ").trim().slice(0, 100);
  if (term) {
    for (const t of document.querySelectorAll<HTMLTemplateElement>("template[data-match]")) {
      let words: unknown = [];
      try {
        words = JSON.parse(t.dataset.match ?? "[]");
      } catch {}
      if (!Array.isArray(words) || !words.some((w) => typeof w === "string" && w.length > 1 && term.includes(w))) continue;
      const box = t.parentElement!;
      const h1 = box.querySelector(":scope > h1");
      const lead = box.querySelector(":scope > .lead");
      const next = t.content.cloneNode(true) as DocumentFragment;
      const nh1 = next.querySelector("h1");
      const nlead = next.querySelector(".lead");
      if (h1 && nh1) h1.replaceWith(nh1);
      if (nlead) lead ? lead.replaceWith(nlead) : box.querySelector(":scope > h1")?.after(nlead);
      break;
    }
  }
}

// Menu on phones
const bar = document.getElementById("top");
const toggle = bar?.querySelector<HTMLButtonElement>(".menu-toggle");
toggle?.addEventListener("click", () => {
  const open = bar!.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? w("Luk") : w("Menu");
});
const closeMenu = () => {
  if (!bar?.classList.contains("open") || !toggle) return;
  bar.classList.remove("open");
  toggle.setAttribute("aria-expanded", "false");
  toggle.textContent = w("Menu");
};
// A tap on the darkened page beside the menu card, or Escape, closes it.
document.addEventListener("click", (e) => {
  const inside = bar?.querySelector(":scope > .wrap") ?? bar;
  if (inside && !inside.contains(e.target as Node)) closeMenu();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
// The skin's dropdowns fold out on a tap in the phone menu.
bar?.querySelectorAll<HTMLButtonElement>(".dd > button").forEach((b) => b.addEventListener("click", () => {
  const open = b.parentElement!.classList.toggle("open");
  b.setAttribute("aria-expanded", String(open));
}));

// Date fields for a visit: from tomorrow, at most a year ahead.
document.querySelectorAll<HTMLInputElement>("input[type=date][data-future]").forEach((d) => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  d.min = day(1);
  d.max = day(366);
});

// The forms' quiet human check (Cloudflare Turnstile), when the site has it: the script is fetched the first time a
// visitor starts filling in a form, never on page load, and most people never see it (it only asks when in doubt).
type Turnstile = { render: (el: HTMLElement, o: Record<string, unknown>) => string; getResponse: (id: string) => string | undefined; reset: (id: string) => void };
const tsKey = document.body.dataset.ts;
let tsLoad: Promise<Turnstile | null> | null = null;
function turnstile(): Promise<Turnstile | null> {
  if (!tsKey) return Promise.resolve(null);
  tsLoad ??= new Promise((done) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => done((window as unknown as { turnstile?: Turnstile }).turnstile ?? null);
    s.onerror = () => done(null);
    document.head.append(s);
  });
  return tsLoad;
}
const tsIds = new WeakMap<HTMLFormElement, string>();
function guard(f: HTMLFormElement) {
  if (!tsKey || tsIds.has(f)) return;
  tsIds.set(f, "");
  void turnstile().then((ts) => {
    if (!ts) return;
    const box = document.createElement("div");
    box.className = "ts";
    f.querySelector("button[type=submit]")?.before(box);
    tsIds.set(f, ts.render(box, { sitekey: tsKey, appearance: "interaction-only", size: "flexible", language: document.documentElement.lang || "da" }));
  });
}

// Forms: sent as JSON to the site's Arpo, never as a page load
document.querySelectorAll<HTMLFormElement>("form[data-form]").forEach((f) => {
  f.addEventListener("focusin", () => guard(f), { once: true });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = f.querySelector<HTMLInputElement>("[name=navn]")!;
    if (!name.value.trim()) return name.focus();
    // "Bliv ringet op" (data-callback) needs a phone number; every other form an e-mail.
    // "Skriv kort" (data-short, the skin's Kontakt os): one field that takes a phone number or an e-mail.
    const short = "short" in f.dataset ? f.querySelector<HTMLInputElement>("[name=kontakt]") : null;
    const reach = short?.value.trim() ?? "";
    if ("callback" in f.dataset) {
      const tel = f.querySelector<HTMLInputElement>("[name=telefon]")!;
      if (tel.value.replace(/\D/g, "").length < 8) return tel.focus();
    } else if (short) {
      if (reach.includes("@") ? !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reach) : reach.replace(/\D/g, "").length < 8) return short.focus();
    } else {
      const mail = f.querySelector<HTMLInputElement>("[name=email]")!;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value)) return mail.focus();
    }
    const btn = f.querySelector<HTMLButtonElement>("button[type=submit]")!;
    const ok = f.querySelector<HTMLElement>(".ok")!;
    const err = f.querySelector<HTMLElement>(".err")!;
    const data: Record<string, unknown> = { side: location.pathname };
    // Fields that can be ticked or filled more than once (Ønsk et besøg: days and times) go as lists.
    new FormData(f).forEach((v, k) => {
      if (k === "dag" || k === "tid") {
        if (String(v)) data[k] = [...((data[k] as string[] | undefined) ?? []), String(v)];
      } else data[k] = String(v);
    });
    if (short) {
      delete data.kontakt;
      data[reach.includes("@") ? "email" : "telefon"] = reach;
    }
    data.kilde = visitSource();
    const tsId = tsIds.get(f);
    if (tsId) data.cf = (await turnstile())?.getResponse(tsId) ?? "";
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = w("Sender…");
    err.hidden = true;
    try {
      const res = await fetch(f.dataset.action!, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error || "");
      ok.hidden = false;
      btn.textContent = w("Sendt");
      send({ e: "f", b: blockOf(f) });
      tagged?.("lead");
      f.querySelectorAll<HTMLInputElement>("input,select,textarea").forEach((x) => (x.disabled = true));
    } catch (x) {
      btn.disabled = false;
      btn.textContent = label;
      if (tsId) void turnstile().then((ts) => ts?.reset(tsId));
      err.textContent = (danishPage && x instanceof Error && x.message) || f.dataset.fallback || "";
      err.hidden = false;
    }
  });
});

// The phone on an ad's landing page (data-turns): its pictures take turns, each with its line - not when the visitor asks for less motion.
document.querySelectorAll<HTMLElement>("[data-turns]").forEach((box) => {
  const shots = [...box.querySelectorAll<HTMLElement>(".lph-frame img")];
  const caps = [...box.querySelectorAll<HTMLElement>(".lph-cap")];
  if (shots.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let at = 0;
  setInterval(() => {
    if (document.hidden) return;
    shots[at].classList.remove("on");
    caps[at]?.classList.remove("on");
    at = (at + 1) % shots.length;
    shots[at].classList.add("on");
    caps[at]?.classList.add("on");
  }, 3600);
});

// "Bliv ringet op" or "Ring selv op" (the landing page's card): which the visitor opened is counted, nothing else.
document.querySelectorAll<HTMLInputElement>("[data-cbk-card] input[data-open]").forEach((tab) =>
  tab.addEventListener("change", () => tab.checked && send({ e: "c", b: blockOf(tab) ?? "top", k: tab.dataset.open })),
);

// Tours on laptops (block "tours"): a tap opens the tour in a layer on the page - our own tour engine only. The back
// button closes it (one step in the history while it is open), so a visitor on a phone stays on the landing page.
// Counted without cookies: which tour was opened, about how long it was looked at, and "Bliv ringet op" opened.
document.querySelectorAll<HTMLElement>("[data-tshow]").forEach((sec) => {
  const dlg = sec.querySelector<HTMLDialogElement>("dialog");
  if (!dlg || typeof dlg.showModal !== "function") return;
  let list: { n: string; u: string }[] = [];
  try {
    list = JSON.parse(dlg.dataset.tours ?? "[]");
  } catch {
    return;
  }
  const stage = dlg.querySelector<HTMLElement>("[data-ts-stage]")!;
  const name = dlg.querySelector<HTMLElement>("[data-ts-name]")!;
  const cb = dlg.querySelector<HTMLButtonElement>("[data-ts-cb]");
  const form = dlg.querySelector<HTMLFormElement>("form");
  const b = blockOf(sec);
  let at = -1;
  let since = 0;
  let stepped = false;
  const timed = () => {
    if (!since || at < 0) return;
    send({ e: "t", b, i: at, a: "x", s: Math.round((Date.now() - since) / 1000) });
    since = 0;
  };
  const open = (i: number) => {
    const tour = list[i];
    if (!tour || !/^https:\/\/tour\.nextview360\.dk\/[a-z0-9-]+/.test(tour.u)) return;
    const frame = document.createElement("iframe");
    frame.src = tour.u;
    frame.title = tour.n;
    frame.allow = "autoplay; fullscreen; xr-spatial-tracking; gyroscope; accelerometer";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    stage.replaceChildren(frame);
    name.textContent = tour.n;
    if (form) form.hidden = true;
    cb?.setAttribute("aria-expanded", "false");
    at = i;
    since = Date.now();
    dlg.showModal();
    try {
      history.pushState({ ...(history.state ?? {}), tour: 1 }, "");
      stepped = true;
    } catch {
      stepped = false;
    }
    send({ e: "t", b, i, a: "o" });
  };
  sec.querySelectorAll<HTMLButtonElement>("[data-ts]").forEach((x) => x.addEventListener("click", () => open(Number(x.dataset.ts))));
  dlg.querySelector("[data-ts-x]")?.addEventListener("click", () => dlg.close());
  // A click on the dark area around the layer closes it too.
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => {
    timed();
    stage.replaceChildren();
    at = -1;
    if (stepped) {
      stepped = false;
      history.back();
    }
  });
  addEventListener("popstate", () => {
    if (!dlg.open) return;
    stepped = false;
    dlg.close();
  });
  // Leaving the page with a tour open: its time is counted then.
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && timed());
  cb?.addEventListener("click", () => {
    if (!form) return;
    const show = form.hidden;
    form.hidden = !show;
    cb.setAttribute("aria-expanded", String(show));
    if (show) {
      form.querySelector<HTMLInputElement>("[name=navn]")?.focus();
      send({ e: "c", b, k: "ringop" });
    }
  });
});

// "Vores arbejde" (skin section workAll): a kind's card shows only those places, and a place's "Gå rundt" opens its
// tour in a layer over the page (as the landing page's laptops: Esc, the cross, the dark area or the back button close
// it). Counted without cookies: which kind was picked (by its number), which place's tour was opened (by its number
// in the list) and about how long it was looked at - Arpo puts names on the numbers from the live page.
document.querySelectorAll<HTMLElement>(".wa").forEach((root) => {
  const b = blockOf(root);
  const grid = root.querySelector<HTMLElement>("[data-wa-grid]");
  const cards = [...root.querySelectorAll<HTMLButtonElement>("[data-wk]")];
  const pick = (n: number, count: boolean) => {
    cards.forEach((c) => {
      const on = Number(c.dataset.wk) === n;
      c.classList.toggle("on", on);
      c.setAttribute("aria-pressed", String(on));
    });
    grid?.classList.toggle("picked", n >= 0);
    grid?.querySelectorAll<HTMLElement>(".wa-t").forEach((t) => (t.hidden = n >= 0 && Number(t.dataset.k) !== n));
    if (count) send({ e: "fl", b, k: n });
  };
  cards.forEach((c) => c.addEventListener("click", () => pick(Number(c.dataset.wk), true)));
  // A link to one place (the pictures at the top): every place is shown again, so it is there.
  const reveal = () => {
    const t = /^#t-[a-z0-9-]+$/.test(location.hash) ? document.getElementById(location.hash.slice(1)) : null;
    if (t?.hidden) pick(-1, false);
  };
  addEventListener("hashchange", reveal);
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#t-"]').forEach((a) =>
    a.addEventListener("click", () => {
      const t = document.getElementById((a.getAttribute("href") ?? "").slice(1));
      if (t?.hidden) pick(-1, false);
    })
  );

  const dlg = root.querySelector<HTMLDialogElement>("dialog[data-wa-dlg]");
  if (!dlg || typeof dlg.showModal !== "function") return;
  let list: ({ n: string; u: string } | null)[] = [];
  try {
    list = JSON.parse(dlg.dataset.tours ?? "[]");
  } catch {
    return;
  }
  const stage = dlg.querySelector<HTMLElement>("[data-ts-stage]")!;
  const name = dlg.querySelector<HTMLElement>("[data-ts-name]")!;
  let at = -1;
  let since = 0;
  let stepped = false;
  const timed = () => {
    if (!since || at < 0) return;
    send({ e: "t", b, i: at, a: "x", s: Math.round((Date.now() - since) / 1000) });
    since = 0;
  };
  const open = (i: number) => {
    const tour = list[i];
    if (!tour || !/^https:\/\/tour\.nextview360\.dk\/[a-z0-9-]+\/?$/.test(tour.u)) return;
    const frame = document.createElement("iframe");
    frame.src = tour.u;
    frame.title = tour.n;
    frame.allow = "autoplay; fullscreen; xr-spatial-tracking; gyroscope; accelerometer";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    stage.replaceChildren(frame);
    name.textContent = tour.n;
    at = i;
    since = Date.now();
    dlg.showModal();
    try {
      history.pushState({ ...(history.state ?? {}), tour: 1 }, "");
      stepped = true;
    } catch {
      stepped = false;
    }
    send({ e: "t", b, i, a: "o" });
  };
  root.querySelectorAll<HTMLButtonElement>("[data-wt]").forEach((x) => x.addEventListener("click", () => open(Number(x.dataset.wt))));
  // Talk to us under the tour: the Kontakt os window opens on the right tab (before its own handler opens it), and
  // which button for which customer's tour is counted.
  dlg.addEventListener(
    "click",
    (e) => {
      const k = (e.target as Element).closest<HTMLAnchorElement>("[data-wa-k]");
      if (!k) return;
      const tab = k.dataset.fane && document.getElementById(`kd-f${k.dataset.fane}`);
      if (tab instanceof HTMLInputElement) tab.checked = true;
      if (at >= 0) send({ e: "t", b, i: at, a: "k", k: k.dataset.waK });
    },
    true,
  );
  dlg.querySelector("[data-ts-x]")?.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => {
    timed();
    stage.replaceChildren();
    at = -1;
    if (stepped) {
      stepped = false;
      history.back();
    }
  });
  addEventListener("popstate", () => {
    if (!dlg.open) return;
    stepped = false;
    dlg.close();
  });
  // Leaving the page with a tour open: its time is counted then, and again from when the visitor comes back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") timed();
    else if (dlg.open && at >= 0 && !since) since = Date.now();
  });
});

// Case: the tour, chapter by chapter (CaseTour.astro) - the picture beside the chapters follows the one in the middle
// of the screen. Without this every chapter is simply shown, each with its own picture on a phone.
document.querySelectorAll<HTMLElement>("[data-ctour]").forEach((box) => {
  const steps = [...box.querySelectorAll<HTMLElement>("[data-ct-step]")];
  const pics = [...box.querySelectorAll<HTMLElement>("[data-ct-pic]")];
  if (!steps.length || !("IntersectionObserver" in window)) return;
  const show = (n: number) => {
    steps.forEach((s) => s.classList.toggle("on", s.dataset.ctStep === String(n)));
    pics.forEach((p) => p.classList.toggle("on", p.dataset.ctPic === String(n)));
  };
  show(0);
  const io = new IntersectionObserver((seen) => seen.forEach((e) => e.isIntersecting && show(Number((e.target as HTMLElement).dataset.ctStep))), { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach((s) => io.observe(s));
});

// Tour layer (nextview360.dk's skin, TourLayer.astro): a link anywhere on the site to one of our tours (also a start
// link to one place in it, ?rum= or ?punkt=) opens the tour over the page, with "Ring mig op" under it, instead of leaving the site. Only tour.nextview360.dk/<slug>
// addresses; "Vores arbejde" and the landing page's laptops have their own layers. The link click itself is counted
// like every link; nothing else is kept.
(() => {
  const dlg = document.querySelector<HTMLDialogElement>("dialog[data-tour-layer]");
  if (!dlg || typeof dlg.showModal !== "function") return;
  const stage = dlg.querySelector<HTMLElement>("[data-ts-stage]")!;
  const name = dlg.querySelector<HTMLElement>("[data-ts-name]")!;
  const about = dlg.querySelector<HTMLInputElement>("[data-tl-tour]");
  const TOUR = /^https:\/\/tour\.nextview360\.dk\/([a-z0-9-]+)\/?(?:\?(?:rum|punkt)=[a-z0-9-]{1,60})?$/;
  let stepped = false;
  // The place's name: data-tour or aria-label on the link, else the end of "Gå rundt hos Halvorsminde", else the slug.
  const titleOf = (a: HTMLAnchorElement, slug: string) =>
    (a.dataset.tour || a.getAttribute("aria-label") || "").trim() ||
    /\b(?:hos|på)\s+(.{2,60})$/i.exec((a.textContent ?? "").trim())?.[1] ||
    slug.split("-").map((x) => (["og", "i", "på"].includes(x) ? x : x.charAt(0).toUpperCase() + x.slice(1))).join(" ");
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.<HTMLAnchorElement>("a[href]");
    if (!a || a.closest("dialog, [data-tshow], [data-wa-dlg]")) return;
    const m = TOUR.exec(a.href);
    if (!m) return;
    e.preventDefault();
    const title = titleOf(a, m[1]);
    const frame = document.createElement("iframe");
    frame.src = a.href;
    frame.title = title;
    frame.allow = "autoplay; fullscreen; xr-spatial-tracking; gyroscope; accelerometer";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    stage.replaceChildren(frame);
    name.textContent = title;
    if (about) about.value = `Fra touren: ${title}`;
    dlg.showModal();
    try {
      history.pushState({ ...(history.state ?? {}), tour: 1 }, "");
      stepped = true;
    } catch {
      stepped = false;
    }
  });
  dlg.querySelector("[data-ts-x]")?.addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  dlg.addEventListener("close", () => {
    stage.replaceChildren();
    if (stepped) {
      stepped = false;
      history.back();
    }
  });
  addEventListener("popstate", () => {
    if (!dlg.open) return;
    stepped = false;
    dlg.close();
  });
})();

// Map, video and tour: the frame is made only when the visitor clicks (nothing is fetched from Google,
// YouTube, Vimeo or Matterport before that). Its address was worked out and checked when the page was built.
document.querySelectorAll<HTMLElement>("[data-embed]").forEach((box) => {
  const btn = box.querySelector<HTMLButtonElement>("button");
  btn?.addEventListener("click", () => {
    const src = box.dataset.embed ?? "";
    if (!src.startsWith("https://")) return;
    const frame = document.createElement("iframe");
    frame.src = src;
    frame.title = box.dataset.title ?? "";
    frame.allow = "autoplay; fullscreen; picture-in-picture; xr-spatial-tracking; gyroscope; accelerometer";
    frame.allowFullscreen = true;
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    box.replaceChildren(frame);
    send({ e: "k", b: blockOf(box), k: (btn.textContent ?? "").trim().slice(0, 60) });
  });
});

// Consent: Google (Consent Mode v2), Meta and LinkedIn only after "Ja tak"
const box = document.querySelector<HTMLElement>("[data-consent]");
if (box) {
  const KEY = "samtykke-v1";
  const ID_KEY = "samtykke-id";
  const w = window as unknown as { dataLayer: unknown[]; gtag: (...a: unknown[]) => void; fbq?: ((...a: unknown[]) => void) & { queue?: unknown[]; callMethod?: unknown }; _linkedin_partner_id?: string };
  const load = (src: string) => {
    const s = document.createElement("script");
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  };
  w.dataLayer = w.dataLayer || [];
  w.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  };
  w.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied" });
  let loaded = false;
  // "ja" = everything, "statistik" or "marketing" = only that, "nej" = nothing.
  const yes = (choice: string) => {
    if (loaded) return;
    loaded = true;
    keepVisit();
    const stat = choice === "ja" || choice === "statistik";
    const mark = choice === "ja" || choice === "marketing";
    const ga4 = stat ? box.dataset.ga4 : undefined;
    const { ads, meta, li } = mark ? box.dataset : ({} as DOMStringMap);
    const on = (b: boolean) => (b ? "granted" : "denied");
    w.gtag("consent", "update", { ad_storage: on(mark), ad_user_data: on(mark), ad_personalization: on(mark), analytics_storage: on(stat) });
    if (ga4 || ads) {
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent((ga4 || ads)!)}`);
      w.gtag("js", new Date());
      // Analytics gets the address as the visitor arrived, campaign tags and all (they were taken out of the bar).
      if (ga4) w.gtag("config", ga4, ARRIVED ? { page_location: location.origin + location.pathname + ARRIVED } : {});
      if (ads) w.gtag("config", ads);
    }
    if (meta) {
      const fbq = ((...a: unknown[]) => (fbq.callMethod ? (fbq.callMethod as (...b: unknown[]) => void)(...a) : fbq.queue!.push(a))) as NonNullable<typeof w.fbq>;
      fbq.queue = [];
      w.fbq = fbq;
      load("https://connect.facebook.net/en_US/fbevents.js");
      // Meta's automatic events (it finds clicks itself) only where the site has said so - and the policy says it.
      if (!box.dataset.metaAuto) fbq("set", "autoConfig", false, meta);
      fbq("init", meta);
      fbq("track", "PageView");
    }
    if (li) {
      w._linkedin_partner_id = li;
      load("https://snap.licdn.com/li.lms-analytics/insight.min.js");
    }
    tagged = (event) => {
      if (ga4 || ads) w.gtag("event", event === "lead" ? "generate_lead" : "contact");
      if (meta) w.fbq?.("track", event === "lead" ? "Lead" : "Contact");
    };
  };
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch {
    /* private window - ask every time */
  }
  const CHOICES = ["ja", "statistik", "marketing"];
  if (saved && CHOICES.includes(saved)) yes(saved);
  else if (saved !== "nej") {
    // The banner waits until the visitor has looked a little: 5 seconds, or a scroll down the page.
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      box.hidden = false;
      removeEventListener("scroll", onScroll);
    };
    const onScroll = () => scrollY > 240 && show();
    addEventListener("scroll", onScroll, { passive: true });
    setTimeout(show, 5000);
  }
  const remember = (v: string) => {
    let id = "";
    try {
      localStorage.setItem(KEY, v);
      id = localStorage.getItem(ID_KEY) || "";
      if (!id) localStorage.setItem(ID_KEY, (id = crypto.randomUUID()));
    } catch {
      /* not kept */
    }
    // The consent log: this answer, under the random id kept with it (a new one each time when nothing is kept).
    if (box.dataset.log && !navigator.webdriver) navigator.sendBeacon(box.dataset.log, JSON.stringify({ c: v, id: id || crypto.randomUUID() }));
    box.hidden = true;
  };
  const pick = box.querySelector<HTMLElement>("[data-consent-pick]");
  const choose = box.querySelector<HTMLElement>("[data-consent-choose]");
  const save = box.querySelector<HTMLElement>("[data-consent-save]");
  box.querySelector("[data-consent-yes]")?.addEventListener("click", () => (remember("ja"), yes("ja")));
  choose?.addEventListener("click", () => {
    if (pick) pick.hidden = false;
    choose.hidden = true;
    if (save) save.hidden = false;
    box.classList.add("cs-open");
  });
  save?.addEventListener("click", () => {
    const kinds = [...box.querySelectorAll<HTMLInputElement>("[data-consent-kind]")].filter((x) => x.checked).map((x) => x.dataset.consentKind);
    const has = (k: string) => kinds.includes(k) || !box.querySelector(`[data-consent-kind="${k}"]`);
    const v = kinds.length === 0 ? "nej" : has("statistik") && has("marketing") ? "ja" : kinds[0]!;
    remember(v);
    if (v === "nej")
      try {
        sessionStorage.removeItem(VISIT_KEY);
      } catch {
        /* nothing kept */
      }
    // A choice that takes something away needs a fresh page; one that only adds loads it now.
    if (loaded) location.reload();
    else if (v !== "nej") yes(v);
  });
  box.querySelector("[data-consent-no]")?.addEventListener("click", () => {
    remember("nej");
    try {
      sessionStorage.removeItem(VISIT_KEY);
    } catch {
      /* nothing kept */
    }
    if (loaded) location.reload();
  });
  // Reopened from the footer: the id of the answer already given, so the visitor can ask about it.
  document.querySelector("[data-consent-open]")?.addEventListener("click", () => {
    const line = box.querySelector<HTMLElement>("[data-consent-id]");
    let id = "";
    try {
      id = localStorage.getItem(ID_KEY) || "";
    } catch {
      /* nothing kept */
    }
    if (line && id) {
      line.querySelector("span")!.textContent = id;
      line.hidden = false;
    }
    let was = "";
    try {
      was = localStorage.getItem(KEY) || "";
    } catch {
      /* nothing kept */
    }
    box.querySelectorAll<HTMLInputElement>("[data-consent-kind]").forEach((x) => (x.checked = was === "ja" || was === x.dataset.consentKind));
    box.hidden = false;
  });
}

// What was seen and used, counted: the view, links and buttons (by their text, a phone number only as "tel"),
// and on leaving how far down the page got and which blocks were on the screen.
// The not-found page counts the address that was asked for (the 30-day watch after a move finds missing redirects).
if (counting && document.body.dataset.missing) send({ e: "404" });
else if (counting) {
  send(arrival());
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
    if (!a) return;
    const href = a.getAttribute("href") ?? "";
    const kind = href.startsWith("tel:") ? "tel" : href.startsWith("mailto:") ? "mail" : "";
    const where = blockOf(a) ?? (a.closest("#top") ? "top" : a.closest("footer") ? "bund" : "fast");
    send({ e: "k", b: where, k: kind || (a.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 60) });
    if (kind) tagged?.("contact");
  });
  const seen = new Set<number>();
  const io = new IntersectionObserver(
    (entries) => entries.forEach((x) => x.isIntersecting && seen.add(Number((x.target.parentElement as HTMLElement).dataset.b))),
    { threshold: 0.35 }
  );
  document.querySelectorAll<HTMLElement>("[data-b]").forEach((b) => b.firstElementChild && io.observe(b.firstElementChild));
  let depth = 0;
  const measure = () => {
    const d = Math.min(100, Math.round(((scrollY + innerHeight) / document.documentElement.scrollHeight) * 100));
    if (d > depth) depth = d;
  };
  addEventListener("scroll", measure, { passive: true });
  measure();
  const sent = new Set<number>();
  let sentDepth = 0;
  // Where the visitor was when they left (the first time the page is hidden): the block in the middle of the screen.
  let left = false;
  const where = () => {
    for (const b of document.querySelectorAll<HTMLElement>("[data-b]")) {
      const r = b.firstElementChild?.getBoundingClientRect();
      if (r && r.top <= innerHeight / 2 && r.bottom >= innerHeight / 2) return Number(b.dataset.b);
    }
    return undefined;
  };
  // How long the page was on the screen before the visitor went on (time with the page hidden doesn't count), sent
  // once with the first leave - the server keeps it only as a rough step (0-10 s, 10-30 s ...).
  let shown = 0;
  let from = document.visibilityState === "visible" ? Date.now() : 0;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") {
      if (!from) from = Date.now();
      return;
    }
    if (from) shown += Date.now() - from;
    from = 0;
    const fresh = [...seen].filter((b) => !sent.has(b));
    const bucket = [100, 75, 50, 25].find((x) => depth >= x) ?? 0;
    if (!fresh.length && bucket <= sentDepth && left) return;
    fresh.forEach((b) => sent.add(b));
    send({ e: "s", b: fresh, d: bucket > sentDepth ? bucket : undefined, u: left ? undefined : where(), t: left ? undefined : Math.round(shown / 1000) });
    left = true;
    sentDepth = Math.max(sentDepth, bucket);
  });

  // How long a film was watched: only while it plays with sound (the films that run silently in the background as
  // decoration don't count), sent when it ends, goes back to silent or the page is left - as a rough step only.
  document.querySelectorAll<HTMLVideoElement>("video").forEach((v) => {
    let watched = 0;
    let since = 0;
    const stop = () => {
      if (since) watched += Date.now() - since;
      since = 0;
    };
    const flush = () => {
      stop();
      const s = Math.round(watched / 1000);
      watched = 0;
      if (s >= 1) send({ e: "v", b: blockOf(v) ?? undefined, s });
    };
    v.addEventListener("playing", () => {
      if (!v.muted && !since && document.visibilityState === "visible") since = Date.now();
    });
    v.addEventListener("pause", stop);
    v.addEventListener("ended", flush);
    v.addEventListener("volumechange", () => {
      if (v.muted) flush();
      else if (!v.paused && !since) since = Date.now();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
      else if (!v.paused && !v.muted && !since) since = Date.now();
    });
  });
}

// Læs op: the page read aloud by the visitor's own browser voice - part by part, the part being read marked. Nothing
// leaves the browser. The button only shows where the browser can speak.
const reader = document.querySelector<HTMLButtonElement>("[data-read]");
if (reader && "speechSynthesis" in window) {
  const synth = window.speechSynthesis;
  const label = reader.querySelector("span")!;
  const startWord = label.textContent ?? "";
  const stopWord = reader.dataset.stop ?? startWord;
  const lang = { da: "da-DK", en: "en-GB", de: "de-DE", sv: "sv-SE", no: "nb-NO", fr: "fr-FR", es: "es-ES", it: "it-IT", nl: "nl-NL", pl: "pl-PL", fi: "fi-FI" }[document.documentElement.lang] ?? document.documentElement.lang;
  let marked: Element | null = null;
  let reading = false;
  const mark = (el: Element | null) => {
    marked?.classList.remove("reading");
    marked = el;
    el?.classList.add("reading");
  };
  const stop = () => {
    reading = false;
    synth.cancel();
    mark(null);
    reader.setAttribute("aria-pressed", "false");
    label.textContent = startWord;
  };
  /** What is read: headings, text, list items, quotes and questions - not forms, menus or hidden parts. */
  const parts = () =>
    [...document.querySelectorAll<HTMLElement>("main h1, main h2, main h3, main p, main li, main blockquote, main dt, main dd, main summary")].filter(
      (el) => !el.closest("form, nav, [hidden], [aria-hidden='true'], .crumbs") && el.offsetParent !== null && (el.textContent ?? "").trim().length > 1 && !el.querySelector("p, li")
    );
  const voice = () => synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
  const readFrom = (list: HTMLElement[], i: number) => {
    if (!reading || i >= list.length) return stop();
    const el = list[i];
    // The text as written (not as shown: an eyebrow in capitals would be spelt out).
    const u = new SpeechSynthesisUtterance((el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 1200));
    u.lang = lang;
    const v = voice();
    if (v) u.voice = v;
    u.rate = 0.95;
    u.onstart = () => {
      mark(el);
      const r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 120) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    u.onend = () => readFrom(list, i + 1);
    u.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? undefined : readFrom(list, i + 1));
    synth.speak(u);
  };
  reader.hidden = false;
  reader.addEventListener("click", () => {
    if (reading) return stop();
    synth.cancel();
    reading = true;
    reader.setAttribute("aria-pressed", "true");
    label.textContent = stopWord;
    // Start at the first part on screen, so a visitor halfway down hears what they are looking at.
    const list = parts();
    const first = Math.max(0, list.findIndex((el) => el.getBoundingClientRect().bottom > 80));
    readFrom(list, first);
  });
  addEventListener("pagehide", () => synth.cancel());
}

// Quiz: each answer gives a point to the results it names; the one with most points is shown first, the next ones
// (with points too) under "Kig også på". All in the browser - nothing is sent. Without scripts every result is listed.
document.querySelectorAll<HTMLFormElement>("form[data-quiz]").forEach((form) => {
  const box = form.nextElementSibling as HTMLElement | null;
  if (!box?.matches("[data-quiz-results]")) return;
  const results = [...box.querySelectorAll<HTMLElement>("[data-result]")];
  const bestLabel = box.querySelector<HTMLElement>("[data-best-label]")!;
  const alsoLabel = box.querySelector<HTMLElement>("[data-also-label]")!;
  const also = box.querySelector<HTMLElement>("[data-also]")!;
  const again = box.querySelector<HTMLButtonElement>("[data-again]")!;
  const err = form.querySelector<HTMLElement>(".err")!;
  const reset = () => {
    results.forEach((r) => {
      r.hidden = true;
      r.classList.remove("best");
      box.insertBefore(r, alsoLabel);
    });
    bestLabel.hidden = alsoLabel.hidden = again.hidden = true;
  };
  reset();
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const sets = [...form.querySelectorAll("fieldset")];
    const picked = sets.map((f) => f.querySelector<HTMLInputElement>("input:checked"));
    if (picked.some((x) => !x)) {
      err.textContent = err.dataset.missing ?? "";
      err.hidden = false;
      sets[picked.findIndex((x) => !x)].scrollIntoView({ block: "center" });
      return;
    }
    err.hidden = true;
    const points = new Map<string, number>();
    for (const input of picked) {
      let to: unknown = [];
      try {
        to = JSON.parse(input!.dataset.to ?? "[]");
      } catch {}
      if (Array.isArray(to)) for (const t of to) if (typeof t === "string") points.set(t, (points.get(t) ?? 0) + 1);
    }
    reset();
    // Highest first; a tie keeps the order the results are written in.
    const ranked = results.map((r, i) => ({ r, i, n: points.get(r.dataset.result ?? "") ?? 0 })).sort((a, b) => b.n - a.n || a.i - b.i);
    const [best, ...rest] = ranked;
    best.r.hidden = false;
    best.r.classList.add("best");
    bestLabel.hidden = false;
    box.insertBefore(best.r, bestLabel.nextSibling);
    const more = rest.filter((x) => x.n > 0).slice(0, 2);
    more.forEach((x) => {
      x.r.hidden = false;
      also.append(x.r);
    });
    alsoLabel.hidden = more.length === 0;
    again.hidden = false;
    form.hidden = true;
    // The result goes with a form on the same page (a quiz landing page: result, then "Kontakt os"), shown in the form
    // so the visitor sees what is sent. Only the result's name - never the answers.
    const result = best.r.querySelector("h3")?.textContent?.trim().slice(0, 100) ?? "";
    document.querySelectorAll<HTMLFormElement>("form[data-form]").forEach((f) => {
      let field = f.querySelector<HTMLInputElement>("input[name=quiz]");
      let note = f.querySelector<HTMLElement>(".quiz-sent");
      if (!field) {
        field = Object.assign(document.createElement("input"), { type: "hidden", name: "quiz" });
        note = Object.assign(document.createElement("p"), { className: "quiz-sent" });
        f.querySelector("button[type=submit]")?.before(field, note);
      }
      field.value = result;
      if (note) note.textContent = w("Dit resultat i quizzen sendes med: {result}").replace("{result}", result);
    });
    send({ e: "q", b: blockOf(form) });
    box.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    best.r.querySelector("h3")?.setAttribute("tabindex", "-1");
    best.r.querySelector<HTMLElement>("h3")?.focus({ preventScroll: true });
  });
  again.addEventListener("click", () => {
    reset();
    form.reset();
    form.hidden = false;
    form.scrollIntoView({ block: "start" });
  });
});

// "Hvad koster et år hos os?": the state's support per week from the official table (src/elevstotte.ts) and the
// household income typed here, and what the family pays with the school's price. Nothing is sent or stored.
document.querySelectorAll<HTMLFormElement>("form[data-support]").forEach((form) => {
  let rates: SupportRates;
  try {
    rates = JSON.parse(form.dataset.support ?? "");
  } catch {
    return;
  }
  const price = form.dataset.price ? Number(form.dataset.price) : null;
  const weeks = form.dataset.weeks ? Number(form.dataset.weeks) : null;
  const income = form.elements.namedItem("indkomst") as HTMLInputElement;
  const children = form.elements.namedItem("born") as HTMLSelectElement;
  const out = form.querySelector<HTMLElement>("[data-out]")!;
  const set = (sel: string, n: number) => {
    const el = out.querySelector(sel);
    if (el) el.textContent = `${n.toLocaleString("da-DK")} kr.`;
  };
  const update = () => {
    const digits = income.value.replace(/\D/g, "");
    if (!digits) return void (out.hidden = true);
    const week = supportPerWeek(rates, Number(digits), Number(children.value));
    set("[data-per-week]", week);
    if (price != null) set("[data-pay]", Math.max(0, price - week));
    if (price != null && weeks != null) set("[data-year]", Math.max(0, price - week) * weeks);
    out.hidden = false;
  };
  form.addEventListener("submit", (e) => e.preventDefault());
  income.addEventListener("input", update);
  income.addEventListener("blur", () => {
    const digits = income.value.replace(/\D/g, "");
    if (digits) income.value = Number(digits).toLocaleString("da-DK");
  });
  children.addEventListener("change", update);
});

// Hjælperen (components/Helper.astro): questions to Arpo, answers shown as plain text. The turns live only in
// this page - nothing is put in storage, so the conversation is gone when the page is closed.
document.querySelectorAll<HTMLElement>("[data-helper]").forEach((box) => {
  const endpoint = box.dataset.helper!;
  const open = box.querySelector<HTMLButtonElement>(".helper-open")!;
  const panel = box.querySelector<HTMLElement>(".helper-panel")!;
  const log = box.querySelector<HTMLElement>(".helper-log")!;
  const form = box.querySelector<HTMLFormElement>(".helper-form")!;
  const field = form.querySelector<HTMLTextAreaElement>("textarea")!;
  const send = form.querySelector<HTMLButtonElement>("button")!;
  const turns: { role: "user" | "assistant"; text: string }[] = [];
  const show = (on: boolean) => {
    panel.hidden = !on;
    open.setAttribute("aria-expanded", String(on));
    if (on) field.focus();
    else open.focus();
  };
  const say = (cls: string, text: string) => {
    const p = document.createElement("p");
    p.className = cls;
    p.textContent = text;
    log.append(p);
    log.scrollTop = log.scrollHeight;
    return p;
  };
  open.addEventListener("click", () => show(panel.hidden));
  // "#hjaelper" opens it: an ad's link that lands in a conversation (Annoncer), or a button on the page. Nothing is
  // asked by itself - the visitor writes the first question.
  if (location.hash === "#hjaelper") setTimeout(() => show(true), 400);
  window.addEventListener("hashchange", () => location.hash === "#hjaelper" && show(true));
  document.addEventListener("click", (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href="#hjaelper"]');
    if (!a) return;
    e.preventDefault();
    show(true);
  });
  box.querySelector("[data-helper-close]")!.addEventListener("click", () => show(false));
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Escape") show(false);
  });
  field.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = field.value.trim().slice(0, 500);
    if (!q || send.disabled) return;
    say("q", q);
    field.value = "";
    turns.push({ role: "user", text: q });
    const wait = say("a wait", "Et øjeblik ...");
    send.disabled = true;
    try {
      const res = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ turns: turns.slice(-6) }) });
      const data = (await res.json().catch(() => ({}))) as { answer?: string; error?: string };
      if (res.ok && data.answer) {
        wait.className = "a";
        wait.textContent = data.answer;
        turns.push({ role: "assistant", text: data.answer });
      } else {
        wait.className = "a";
        wait.textContent = data.error || "Hjælperen kunne ikke svare lige nu.";
        turns.pop();
      }
    } catch {
      wait.className = "a";
      wait.textContent = "Hjælperen kunne ikke svare lige nu. Prøv igen om lidt.";
      turns.pop();
    }
    send.disabled = false;
    log.scrollTop = log.scrollHeight;
  });
});

// A link to a part of a page ("Læs om cookies" -> /privatlivspolitik#cookies): pictures and fonts that load after the
// browser's own jump move the part away, so it's found again once the page has loaded - unless the visitor has
// scrolled themselves since.
{
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && id !== "hjaelper") {
    let moved = false;
    const mark = () => (moved = true);
    ["wheel", "touchstart", "keydown"].forEach((e) => addEventListener(e, mark, { once: true, passive: true }));
    const go = () => {
      if (moved) return;
      document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" });
    };
    if (document.readyState === "complete") go();
    else addEventListener("load", go, { once: true });
    document.fonts?.ready.then(go).catch(() => {});
    setTimeout(go, 1200);
  }
}
