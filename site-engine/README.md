# site-engine

Motoren til hjemmesider bygget i Arpo. En side er én indholdsfil (`sites/<id>.json`): virksomheden, ét eller flere designs og siderne. Hver side består af blokke. Filen bliver til en hurtig, statisk side.

- `src/schema.ts` er kontrakten. Alt indhold tjekkes her, før noget bygges. Indholdet kan komme fra en AI eller en kunde, så intet er betroet: tekst escapes, links skal være https, en sti, `tel:` eller `mailto:`, og farver skal være farver.
- `scripts/prepare.mjs` tjekker filen (`SITE_FILE`, standard er `sites/nextview360.json`). Den skriver indhold, design (CSS-variabler) og skrifttyper (egne filer, ingen Google) til `src/generated/` og kopierer `sites/<id>/public` til `/site`.
- Blokkene ligger i `src/components/blocks/`:
  - hero
  - facts
  - services
  - textImage
  - team
  - news
  - faq
  - contact
  - signup
  - cta
  - steps
  - pricing
  - text
- Hver side får:
  - SEO-hoved;
  - JSON-LD: virksomhed, side, FAQ og brødkrummer;
  - `sitemap.xml`, `robots.txt` og `llms.txt`;
  - en streng CSP;
  - en opkaldsknap på mobil;
  - samtykke (Consent Mode v2). Google, Meta og LinkedIn indlæses først efter et ja.
- Flere sprog (`src/i18n.ts`): `languages` slår ekstra sprog til, og `translations` har oversættelserne (original tekst -> oversættelse, og sidens adresse pr. sprog). Hvert sprog ligger på `/<kode>/...` med sprogvælger, hreflang og egne linjer i sitemap. Motorens egne ord går gennem `t()`. Privatlivspolitikken, Spørg-hjælperen og elevstøtte-beregneren er kun på sidens eget sprog.

```
npm ci
npm run build                     # dist/
SHOTS=/tmp/x npm run check:mobile # hver side på 390 og 1280 px
```

Kun det live domæne bygges med `SITE_INDEXABLE=1`. Alle forhåndsvisninger er lukket for Google.
