export {};
/*
 * The little the pages do in the browser: the menu on phones, the forms and
 * the consent banner. No outside script is loaded unless the visitor says yes
 * to it (Consent.astro).
 */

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
  const q = new URLSearchParams(location.search);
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
  const q = new URLSearchParams(location.search);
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

// Menu on phones
const bar = document.getElementById("top");
const toggle = bar?.querySelector<HTMLButtonElement>(".menu-toggle");
toggle?.addEventListener("click", () => {
  const open = bar!.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "Luk" : "Menu";
});

// Date fields for a visit: from tomorrow, at most a year ahead.
document.querySelectorAll<HTMLInputElement>("input[type=date][data-future]").forEach((d) => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  d.min = day(1);
  d.max = day(366);
});

// Forms: sent as JSON to the site's Arpo, never as a page load
document.querySelectorAll<HTMLFormElement>("form[data-form]").forEach((f) => {
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = f.querySelector<HTMLInputElement>("[name=navn]")!;
    const mail = f.querySelector<HTMLInputElement>("[name=email]")!;
    if (!name.value.trim()) return name.focus();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.value)) return mail.focus();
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
    data.kilde = visitSource();
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Sender…";
    err.hidden = true;
    try {
      const res = await fetch(f.dataset.action!, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error || "");
      ok.hidden = false;
      btn.textContent = "Sendt";
      send({ e: "f", b: blockOf(f) });
      tagged?.("lead");
      f.querySelectorAll<HTMLInputElement>("input,select,textarea").forEach((x) => (x.disabled = true));
    } catch (x) {
      btn.disabled = false;
      btn.textContent = label;
      err.textContent = (x instanceof Error && x.message) || f.dataset.fallback || "";
      err.hidden = false;
    }
  });
});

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
  const yes = () => {
    if (loaded) return;
    loaded = true;
    keepVisit();
    const { ga4, ads, meta, li } = box.dataset;
    w.gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" });
    if (ga4 || ads) {
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent((ga4 || ads)!)}`);
      w.gtag("js", new Date());
      if (ga4) w.gtag("config", ga4);
      if (ads) w.gtag("config", ads);
    }
    if (meta) {
      const fbq = ((...a: unknown[]) => (fbq.callMethod ? (fbq.callMethod as (...b: unknown[]) => void)(...a) : fbq.queue!.push(a))) as NonNullable<typeof w.fbq>;
      fbq.queue = [];
      w.fbq = fbq;
      load("https://connect.facebook.net/en_US/fbevents.js");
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
  if (saved === "ja") yes();
  else if (saved !== "nej") box.hidden = false;
  const remember = (v: string) => {
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* not kept */
    }
    box.hidden = true;
  };
  box.querySelector("[data-consent-yes]")?.addEventListener("click", () => (remember("ja"), yes()));
  box.querySelector("[data-consent-no]")?.addEventListener("click", () => {
    remember("nej");
    try {
      sessionStorage.removeItem(VISIT_KEY);
    } catch {
      /* nothing kept */
    }
    if (loaded) location.reload();
  });
  document.querySelector("[data-consent-open]")?.addEventListener("click", () => (box.hidden = false));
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
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") return;
    const fresh = [...seen].filter((b) => !sent.has(b));
    const bucket = [100, 75, 50, 25].find((x) => depth >= x) ?? 0;
    if (!fresh.length && bucket <= sentDepth) return;
    fresh.forEach((b) => sent.add(b));
    send({ e: "s", b: fresh, d: bucket > sentDepth ? bucket : undefined });
    sentDepth = Math.max(sentDepth, bucket);
  });
}
