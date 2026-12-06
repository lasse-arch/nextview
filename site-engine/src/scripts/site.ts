export {};
/*
 * The little the pages do in the browser: the menu on phones, the forms and
 * the consent banner. No outside script is loaded unless the visitor says yes
 * to it (Consent.astro).
 */

// Menu on phones
const bar = document.getElementById("top");
const toggle = bar?.querySelector<HTMLButtonElement>(".menu-toggle");
toggle?.addEventListener("click", () => {
  const open = bar!.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.textContent = open ? "Luk" : "Menu";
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
    const data: Record<string, string> = { side: location.pathname };
    new FormData(f).forEach((v, k) => (data[k] = String(v)));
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
      f.querySelectorAll<HTMLInputElement>("input,select,textarea").forEach((x) => (x.disabled = true));
    } catch (x) {
      btn.disabled = false;
      btn.textContent = label;
      err.textContent = (x instanceof Error && x.message) || f.dataset.fallback || "";
      err.hidden = false;
    }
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
    if (loaded) location.reload();
  });
  document.querySelector("[data-consent-open]")?.addEventListener("click", () => (box.hidden = false));
}

// Cookieless counting: one anonymous "this page was seen" per view - no cookie, nothing kept in the browser, no id.
// Only on the published site (Arpo sets data-count there), and never as a bot that says so.
const count = document.body.dataset.count;
if (count && !navigator.webdriver) navigator.sendBeacon(count, JSON.stringify({ p: location.pathname }));
