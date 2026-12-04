# Sikkerhed og beredskab

Hvad der beskytter Arpo, tours og kundesider, hvad vi gør fast, og hvad vi gør, hvis noget går galt.
Ingen nøgler, adgangskoder eller værdier her - kun navne og fremgangsmåder. Hemmeligheder ligger kun i Vercel
(og i en password manager uden for Vercel).

## 1. Backup

| Lag | Hvor | Hvad |
| --- | --- | --- |
| Neon (betalt plan) | Neon, EU/Frankfurt | Point-in-time restore af hele databasen. Første valg ved en fejl i data. |
| Natlig backup | Vercel Blob (privat store) | Alle tabeller, krypteret (AES-256-GCM, `BACKUP_KEY`), 30 nætter. Åbnes og tælles efter, inden den gemmes. |
| Kopi uden for Vercel | Cloudflare R2 på en **separat konto** | Samme fil hver nat, tjekket med R2's kontrolsum. Arpo sletter aldrig noget dér. |
| Tourenes filer | R2 (`files/`) | Billeder, videoer og lyd fra Vercel Blob. Kun nye filer, hver 3. time. |
| Underskrevne kontrakter | Google Drev + R2 (`contracts/`) | Hovedkontrakter, kontrakter uden deal og tillægskontrakter. Med det samme, når alle har skrevet under, og ellers ved næste kørsel hver 3. time. |
| Ansættelseskontrakter | Databasen (+ Drev) | Gemt hos medarbejderen i Arpo, så de er med i den natlige backup. |

Deals, salg, fakturaer, kunder og alt andet i Arpo ligger i databasen og er med i den natlige backup.

### Sæt R2-kopien op (én gang)

1. Opret en ny Cloudflare-konto (ikke den, tours og kundesider ligger på), med 2FA og en anden e-mail end den daglige.
2. R2 → opret bucket `arpo-backup`, jurisdiktion **EU**.
3. Bucket → Settings:
   - **Bucket lock rule**: alle objekter, 35 dage. Så kan ingen slette eller overskrive en backup i 35 dage, heller ikke med nøglen.
   - **Lifecycle rule**: slet objekter efter 180 dage.
4. R2 → Manage API tokens → **Object Read & Write**, kun bucket `arpo-backup`. Ikke Admin.
5. Vercel → Arpo → Environment Variables (Production):
   - `R2_BACKUP_ACCOUNT_ID`
   - `R2_BACKUP_ACCESS_KEY_ID`
   - `R2_BACKUP_SECRET_ACCESS_KEY`
   - `R2_BACKUP_BUCKET` = `arpo-backup`
   - `R2_BACKUP_EU` = `1`
6. Health → "Tag backup nu". Linjen "Backup uden for Vercel" skal blive grøn, og inden for 3 timer også "Filer uden for Vercel" og "Kontrakter uden for DocuSeal".

`BACKUP_KEY` skal også ligge i password manageren. Uden den kan ingen backup åbnes.

### Gendannelsestest (hvert kvartal)

En backup, der aldrig er lagt tilbage, er ikke en backup.

1. Neon → opret en ny, **tom** database (fx `restore-test`). Brug aldrig den rigtige database.
2. Giv den Arpos tabeller: `DATABASE_URL=<test-database> npx prisma migrate deploy`.
3. Hent nyeste backup fra R2 (Cloudflare-dashboardet → bucket → download).
4. `BACKUP_KEY=<nøglen> npx tsx scripts/restore-backup.ts <filen> <test-database-URL>`.
5. Tjek stikprøver: antal deals, kunder og tours svarer til Arpo; åbn et par rækker.
6. Slet test-databasen igen.
7. Health → "Gendannelsestest" → "Markér som testet". Health bliver gul efter 100 dage.

### Hvis tourenes filer er væk (Vercel Blob)

1. Opret et nyt Blob-lager i Vercel.
2. Kør `scripts/restore-files.ts`. Det står øverst i filen, hvordan.
   - Filerne lægges tilbage fra R2 med samme stier.
   - Adresserne i databasen rettes til det nye lager.
   - Prøv først med `--dry-run`.
3. Sæt det nye `BLOB_READ_WRITE_TOKEN` i Vercel.
4. Tryk "Opdater alle udgivne tours".

De udgivne tours på tour.nextview360.dk har deres egne kopier og virker hele tiden.

## 2. Ekstern overvågning

Health-siden i Arpo hjælper ikke, når Arpo selv er nede. Overvågningen skal derfor køre et andet sted.

- Tjenesten er fx Better Stack eller UptimeRobot, med deres app på telefonen og push-alarm.
- Tjek hvert minut. Alarm efter to fejl i træk.

| Hvad | Adresse | Forventet |
| --- | --- | --- |
| Arpo (inkl. database) | `https://nextview360.dk/api/health` | 200 (503 = databasen svarer ikke) |
| Tours | `https://tour.nextview360.dk/` | 200 |
| Hjemmesiden | `https://nextview360.dk/` | 200 |
| Hver kundeside | kundens domæne | 200, og et ord fra forsiden |

- `/api/health` har en grænse på 30 kald i minuttet pr. adresse, og det er rigeligt.
- Hver ny kundeside lægges på listen, når den går live.
- SSL-udløb overvåges i samme tjeneste.

## 3. Nøgler: mindst mulige rettigheder og fast udskiftning

| Nøgle | Må kun | Udskiftes |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` (tours) | Pages: Edit på projektet `nextview-tours` | hver 6. måned |
| Udgivelsesnøgle til kundesider | Pages: Edit på kundesidernes projekter, intet DNS, ingen konto-indstillinger | hver 6. måned |
| R2 backup-nøgle | Object Read & Write på `arpo-backup` | hver 12. måned |
| Annoncer (Google/Meta/LinkedIn) | system-bruger/partneradgang med kun annonce-rettigheder, ingen betalingsmetoder | hver 6. måned, og når nogen stopper |
| `AUTH_SECRET` | logger alle ud, når den skiftes | ved mistanke |
| `BACKUP_KEY` | gammel nøgle gemmes, så gamle backups kan åbnes | ved mistanke |
| Google OAuth, Dinero, DocuSeal, Resend, SureSMS, Anthropic, Gemini | hver sin egen nøgle, kun Arpo | hver 12. måned |

- Nøgler oprettes med en udløbsdato, hvor tjenesten tillader det.
- Én nøgle pr. formål. Ingen deles mellem Arpo og en persons egen brug.
- Når en medarbejder stopper:
  - deaktiver brugeren i Arpo, så sessionerne dør med det samme;
  - fjern personen fra Vercel, Cloudflare, Neon, Google Workspace og annoncekonti;
  - skift de nøgler, personen har set.

## 4. Content-Security-Policy

- Overalt håndhæves: ingen `<object>`/`<embed>`, ingen `<base>` til andre steder (`next.config.ts`).
- Arpo, `/kunde` og login har den fulde politik med nonce (`src/lib/csp.ts`, `src/proxy.ts`).
- Den kører i testtilstand (Report-Only) først. Browserne melder, hvad der ville være blokeret, og det vises under Health → "Indholdspolitik".
- Når listen kun viser ting, vi ikke selv bruger (fx browserudvidelser), sættes `ENFORCE = true` i `src/lib/csp.ts`.
- En ny ekstern tjeneste i Arpo kræver, at dens adresse skrives ind i `src/lib/csp.ts`.

## 5. Hvis Arpo bliver hacket

1. **Luk ned (første time)**
   - Kræv Google-login (fjern `ALLOW_PASSWORD_LOGIN`).
   - Skift `AUTH_SECRET` i Vercel, så alle bliver logget ud, og deploy.
   - Skift alle nøgler i tabellen ovenfor, de vigtigste først: Cloudflare, Neon-adgangskode, Google, Dinero.
2. **Tjek det offentlige**
   - Tours og kundesider ligger som faste udgaver på Cloudflare og virker uden Arpo.
   - Sammenlign de udgivne filer med de godkendte versioner, og rul tilbage i Cloudflare, hvis noget er ændret.
3. **Undersøg**
   - Vercel-logs, Arpos aktivitetslog, Neon-logs, Google Workspace-loginhistorik.
   - Find ud af hvem, hvad og hvornår.
4. **Gendan**
   - Neon point-in-time til før angrebet, eller den natlige backup fra R2. Den kan ikke være slettet i 35 dage.
5. **Underret**
   - Datatilsynet inden 72 timer, hvis persondata kan være berørt.
   - Kunderne, hvor vi er databehandler, uden unødig forsinkelse.
   - Skriv ned, hvad der skete, og hvad vi ændrer.
