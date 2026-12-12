import { TEXT, type Lang } from "./text";

/*
 * The backup card in /kunde: that the site is backed up every night (lib/backup.ts takes all of Arpo, the sites'
 * content, versions and files included; lib/offsite-files.ts and offsite-backup.ts copy them to another provider),
 * when the latest was, and a copy of the published site to download (api/kunde/hjemmeside/[id]/kopi).
 */
export function SiteBackup({ name, href, last, offsite, lang }: { name: string | null; href: string; last: Date | null; offsite: boolean; lang: Lang }) {
  const t = TEXT[lang].backup;
  const when = last?.toLocaleString(lang === "en" ? "en-GB" : "da-DK", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" });
  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-full bg-[#e8f5ec] text-[#248a3d]" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z" />
            <path d="M9 12l2 2 4-4" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] font-bold tracking-tight">{name ? `${t.title}: ${name}` : t.title}</h2>
          <p className="mt-0.5 text-[14px] text-[#6e6e73]">
            {t.lead} {offsite ? t.offsite : ""}
          </p>
          {when && <p className="mt-1.5 text-[13px] font-medium text-[#248a3d]">{t.last(when)}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a href={href} className="rounded-full bg-[#1d1d1f] px-3.5 py-1.5 text-[14px] font-semibold text-white">
              {t.copy}
            </a>
            <span className="text-[12px] text-[#8e8e93]">{t.copyNote}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
