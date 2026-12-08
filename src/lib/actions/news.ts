"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getViewAs, requireUser } from "@/lib/auth";

/** Posting a feature announcement is admin-only - everyone else just reads. */
export async function createNewsPost(input: {
  title: string;
  body: string;
  screenshotUrl: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (user.role !== "ADMIN") return { ok: false, error: "Kun admin kan oprette nyheder." };

  const title = input.title.trim();
  const body = input.body.trim();
  if (!title || !body) return { ok: false, error: "Udfyld både titel og tekst." };

  await prisma.newsPost.create({
    data: { title, body, screenshotUrl: input.screenshotUrl, createdById: user.id },
  });
  // The poster shouldn't see their own post as "unread" the moment they land back on the page.
  await prisma.user.update({ where: { id: user.id }, data: { newsReadAt: new Date() } });

  revalidatePath("/arpo/nyheder");
  return { ok: true };
}

export async function deleteNewsPost(postId: string): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Kun admin kan slette nyheder.");
  await prisma.newsPost.delete({ where: { id: postId } });
  revalidatePath("/arpo/nyheder");
}

/** Called when /nyheder is opened, so the header badge clears. Deliberately
 * no revalidatePath here - it's called directly from the page's own render
 * (not a Server Action invocation), and revalidating during render is
 * disallowed by Next.js. Not needed anyway: /nyheder and the layout's badge
 * both read fresh from the DB on every request already (they're dynamic
 * routes, via the cookie-reading requireUser/getCurrentUser call). */
export async function markNewsRead(): Promise<void> {
  const user = await requireUser();
  // Not while an admin only views Arpo as them ("Se som").
  if (await getViewAs()) return;
  await prisma.user.update({ where: { id: user.id }, data: { newsReadAt: new Date() } });
}

export async function getUnreadNewsCount(userId: string, newsReadAt: Date | null): Promise<number> {
  await requireUser();
  return prisma.newsPost.count({
    where: { createdAt: { gt: newsReadAt ?? new Date(0) }, createdById: { not: userId } },
  });
}

/**
 * The three feature announcements requested when /nyheder shipped, seeded
 * automatically instead of needing production DB access (this sandbox only
 * ever talks to the local dev database) - the first admin to open the page
 * after deploy creates any of these that don't exist yet, keyed by title so
 * it only ever runs once per post. createdAt is backdated a little so they
 * read in the order the features actually shipped, oldest first.
 */
const DEFAULT_POSTS: { title: string; body: string; minutesAgo: number; screenshotUrl: string }[] = [
  {
    minutesAgo: 0,
    title: "Tekst-feedback i kundegennemsynet",
    body: "Når kunden åbner gennemsyns-linket, er der nu en knap \"Tekst-feedback\" ved siden af \"Giv feedback\". Den viser alle tourens tekster samlet efter hvor de står - velkomsten, menuen, stedkort, Vis mig rundt og så videre - med \"Nuværende tekst\" og et felt til den nye. \"Vis hvor\" flyver touren hen til stedet, og der er søgning, så lange tours er nemme at komme igennem. Kunden sender alle rettelser på én gang, og det de har skrevet, bliver gemt, til de sender.\n\nI editorens Feedback-fane står hver rettelse som nuværende og ny tekst, og \"Ret teksten i touren\" (eller \"Ret alle tekster i touren\") skifter teksten alle steder, den står. Husk at gemme bagefter.",
    screenshotUrl: "/news/tekst-feedback.png",
  },
  {
    minutesAgo: 0,
    title: "Giv nextviewAI rapporter - den bruger tallene",
    body: "Under Generator → Spørg er der nu \"Rapporter\". Sæt et link ind til en rapport eller undersøgelse - en side, en PDF eller et delt Google Drive-link - eller upload PDF'en. nextviewAI læser den én gang og gemmer noter med alle de vigtige tal, fx fra CompanYoungs \"Unges valg af efterskole 2025\".\n\nTallene bliver brugt i Spørg nextviewAI, i mødeforberedelser, på opkaldskort og i \"Spørg videre\" - når de passer til kunden - og nextviewAI nævner altid rapporten, når den bruger et tal fra den. Tryk på en rapport for at se noterne.",
    screenshotUrl: "/news/rapporter.png",
  },
  {
    minutesAgo: 0,
    title: "Forberedelser: se kilderne, og spørg videre",
    body: "Under Generator → Spørg og Første opkald viser forberedelserne nu, hvor nextviewAI har sine oplysninger fra. Et lille tal efter en oplysning er kilden - tryk på det, og siden åbner. Under hvert afsnit står de sider, det bygger på, og nederst \"Hvor nextviewAI har det fra\" med alle kilderne, også kundens hjemmeside og det, vi har i Arpo.\n\nUnder hver forberedelse kan du nu \"Spørge videre\" - fx \"Hvem er de i konkurrence med?\" eller \"Hvad er elevtallet, og hvor mange har de plads til?\". nextviewAI svarer ud fra forberedelsen og søger på nettet, når den skal bruge mere, med kilder på svaret. Spørgsmål og svar bliver gemt ved forberedelsen, så kollegerne kan se dem.",
    screenshotUrl: "/news/spoerg-videre.png",
  },
  {
    minutesAgo: 0,
    title: "Sæt din tilgængelighed hurtigere - eller skriv den",
    body: "Under Filmninger → Min tilgængelighed kan du nu skrive, hvornår du kan, i én linje - fx \"uge 44, kun fra 11-20 hver dag, dog ikke lørdag og søndag\", \"hverdage i december 8-16\" eller \"næste uge ikke ledig\". Arpo regner selv dagene og tiderne ud og viser dem, før du trykker Gem.\n\nDu kan også vælge dage med Alle, Hverdage eller Weekender, trykke på en uge for hele ugen, trække med musen hen over dagene på computeren - og stadig trykke på dagene én ad gangen.",
    screenshotUrl: "/news/ledig-skriv-det.png",
  },
  {
    minutesAgo: 0,
    title: "Automatiske betalingspåmindelser",
    body: "Betaler en kunde ikke, sørger Arpo nu selv for opfølgningen. 7 dage efter forfald får kunden en venlig, personlig påmindelse fra Lasse. Derefter sender Dinero to rykkere med 10 dages mellemrum, og til sidst kommer en sidste personlig påmindelse med 10 dages frist, før produktet lukkes og sagen går til inkasso. Overskrides fristen, får Lasse en opgave om at sende kunden til inkasso.\n\nArpo tjekker hver dag i Dinero, om fakturaen er betalt, før noget sendes. Ved hver faktura på dealen kan I se, hvor langt den er, og om påmindelserne er åbnet. Har I aftalt en afdragsordning, kan påmindelserne slås fra på dealen.\n\nFlowet gælder fakturaer sendt fra 30. november 2026.",
    screenshotUrl: "/news/betalingspaamindelser.png",
  },
  {
    minutesAgo: 0,
    title: "Kunder der ikke betaler: hæv aftalen og fakturér resten",
    body: "Under \"Meld konkurs/stoppet\" på dealen kan admin nu vælge \"Misligholdt / inkasso\". Arpo viser, hvad der mangler at blive faktureret: resten af bindingen for hvert produkt og en etablering, der ikke er faktureret endnu. Med \"Hæv aftalen og fakturér resten\" sendes det som én slutfaktura i Dinero med 8 dages betaling, og kundens ubetalte fakturaer markeres som sendt til inkasso.\n\nUnder Vækst ser I kunderne for sig: hvad de skylder, hvad de var solgt for, og hvad de har betalt.\n\nKontrakterne har samtidig fået konkrete betalingsvilkår: aftalen kan ophæves, når en faktura er ubetalt 30 dage efter forfald trods rykker, eller når kunden har betalt to fakturaer for sent inden for 12 måneder - og så forfalder resten af bindingen straks. Kontrakter med en optagelse har desuden et gebyr på 2.800 kr. ekskl. moms, hvis optagelsen aflyses eller flyttes mindre end 12 timer før.",
    screenshotUrl: "/news/misligholdt-inkasso.png",
  },
  {
    minutesAgo: 0,
    title: "Tilføj et produkt til en kunde med en ny kontrakt",
    body: "Har en kunde allerede skrevet under, og køber de mere - fx en hjemmeside oven i touren - trykker du \"Tilføj produkt (ny kontrakt)\" under Kontrakt på dealen. Du vælger kun det nye produkt, pris og binding, og kunden får en ny kontrakt til underskrift. Der oprettes ikke en ny deal.\n\nNår den er underskrevet, sætter du produktet live, når det er leveret. Månedsprisen faktureres fra live-datoen og for sin egen binding, og etableringen som aftalt i kontrakten. Forfalder det samtidig med kundens andre produkter, kommer det på samme faktura.\n\nSælgeren, der sender tillægskontrakten, får provision af den som et nyt salg. Den tæller med i salget for måneden, i MRR fra live-datoen, på dashboardet, under Vækst, i prognosen og i målene. Kunden kan hente tillægskontrakten på sin side under Kontrakt.\n\nOpsiges kunden, bliver et tilføjet produkt med længere binding ved med at blive faktureret, til dens binding er slut.",
    screenshotUrl: "/news/tillaegskontrakt.png",
  },
  {
    minutesAgo: 0,
    title: "Alle møder med kunden under Book møde",
    body: "Under Book møde på dealen kan du nu se alle møder med kunden og deres status: Kommende, Afholdt (datoen er ovre) eller Aflyst - også når mødet er slettet i Google Kalender. Flyttes et møde i Google Kalender, får det den nye tid i Arpo.\n\nNår dagen for det første møde er ovre, booker Book møde kundens næste møde (2. møde, 3. møde …), og det første møde bliver stående. Alle møder tæller med i møder booket, og under Kalender kan I se, hvor mange møder det i gennemsnit tager at lukke en aftale.",
    screenshotUrl: "/news/opfoelgningsmoede.png",
  },
  {
    minutesAgo: 0,
    title: "Filmere: tilgængelighed, opgaver og udbetaling",
    body: "Har du rollen Filmer, finder du nu tre ting under Filmninger:\n\nMin tilgængelighed: sæt de dage, du kan filme de næste 3 måneder - hele dagen, formiddag, eftermiddag eller dine egne tider. Tryk på \"Tir\" for at vælge alle tirsdage på én gang.\n\nMine opgaver: hvornår og hvor du skal filme, kontaktperson med telefon og e-mail, skolens hjemmeside, hvem der har solgt opgaven, og hvad der er aftalt med kunden.\n\nUnder Mig ser du dine timer og en estimeret udbetaling for denne og sidste måned.\n\nNår en filmning bookes, viser dialogen ved hvert navn, om personen er ledig den dag eller allerede skal filme. Admin har desuden Planlægning med alle filmere for de næste to uger.",
    screenshotUrl: "/news/filmer-ledig.png",
  },
  {
    minutesAgo: 0,
    title: "HR: læg en underskrevet kontrakt ind",
    body: "Har en medarbejder allerede skrevet under på en kontrakt (fx på papir), kan den nu lægges ind i HR. Under Ny medarbejder vælger du \"Vi har allerede en underskrevet kontrakt\" og vælger PDF'en og datoen. Er personen allerede oprettet, gør du det på medarbejderens kort under Ansættelseskontrakt.\n\nKontrakten gemmes i Arpo og i Drev (mappen Nextview360 - Ansættelseskontrakter). Kontrakter, der underskrives gennem Arpo, gemmes nu også af sig selv. Kun admin og personen selv kan åbne den, og hver gang logges det.",
    screenshotUrl: "/news/hr-kontrakt.png",
  },
  {
    minutesAgo: 0,
    title: "Kørepenge og kørselsregnskab",
    body: "Under Mig → Kørsel registrerer du kørsel i egen bil for arbejdet. Vælg et af dine møder eller filmninger, så udfyldes dato, adresse og formål. Vælg om du kører fra kontoret eller hjemmefra, hvad turen var (kundebesøg, filmning, opfølgning ...), og din nummerplade.\n\nNår en admin har godkendt turen, kommer kørepengene med lønnen efter Skattestyrelsens satser (3,94 kr. pr. km i 2026 op til 20.000 km om året, 2,28 kr. derover). Kørselsregnskabet for måneden kan hentes som PDF.\n\nDeals har også fået en ny fase, Booket filmning dag, efter Kontrakt underskrevet. Book filming flytter dealen dertil af sig selv.",
    screenshotUrl: "/news/koersel.png",
  },
  {
    minutesAgo: 0,
    title: "HR: lønsedler-grundlag, opsigelse og tjeklister",
    body: "Under HR → Lønsedler-grundlag står hver måned det, lønsystemet skal bruge pr. medarbejder: lønmodel og løn, registrerede timer mod normtiden, fravær pr. type og månedens provision. Hent det som CSV til import eller som PDF. Mangler nogen at registrere timer, står det som en bemærkning, før lønnen køres.\n\nPå medarbejderkortet registreres en opsigelse: Arpo regner sidste arbejdsdag ud efter funktionærloven (også i prøvetiden), og adgangen til Arpo lukker af sig selv dagen efter. Der er tjeklister for, når nogen starter og stopper.\n\nHR-oplysninger slettes automatisk 5 år efter, at ansættelsen er ophørt, og registreret arbejdstid efter de 5 år, arbejdstidsloven kræver.",
    screenshotUrl: "/news/hr-loen.png",
  },
  {
    minutesAgo: 0,
    title: "Optagelsesbrief og genoptagelse",
    body: "Når kontrakten er underskrevet, beder dealen nu om en optagelsesbrief: skal der drone med, og hvad er aftalt med kunden - hvor og hvad der skal filmes, og hvad der ikke må komme med. Indtil den er udfyldt, står dealen som en advarsel på dealen og under Min dag.\n\nOptageren ser briefen ved hver opgave under Mine filmninger - også på telefonen.\n\nPå en kunde, der er live, kan I nu booke en genoptagelse med sin egen brief og kalenderinvitation. Kontrakten indeholder 1 årlig genoptagelse pr. lokation: Arpo viser, om den er brugt i kontraktåret, og en genoptagelse kan markeres som den årlige eller som ekstra.",
    screenshotUrl: "/news/optagelsesbrief.png",
  },
  {
    minutesAgo: 0,
    title: "HR: medarbejdere, timer, ferie og fravær",
    body: "Arpo har nu HR. Under Virksomheden → HR (kun admin) står alle, der arbejder for Nextview360: ansatte og freelancere, med stilling, ansættelse, løn og løn-historik. Lønnen kan kun ses af admin og personen selv, og hver gang en admin åbner den, bliver det logget. CPR-nummer og bankkonto gemmes ikke i Arpo, kun i lønsystemet.\n\nAlle har fået en ny side, Mig. Her registrerer man sin arbejdstid, som arbejdstidsloven kræver: dagene er udfyldt med den aftalte tid (7,4 timer), man retter de dage, der var anderledes, og trykker Registrér ugen. Man kan også søge ferie og fri og melde sig syg, og se sit ferieregnskab (2,08 dage pr. måned efter ferieloven).\n\nAdmin godkender uger og fravær i HR. Der er advarsler ved mere end 48 timer om ugen i snit, for lange dage og manglende fridøgn. Registreret tid kan ikke slettes, og alle rettelser gemmes. Nye ansatte kan få rollen Medarbejder, som kun ser Mig.",
    screenshotUrl: "/news/hr.png",
  },
  {
    minutesAgo: 0,
    title: "Min dag: din dag på én side",
    body: "Øverst under Salg er der en ny side, Min dag. Her står, hvor mange møder du skal booke i dag og i denne uge, regnet ud fra dit eget mål (eller årets plan), og hvor langt du er.\n\nNedenunder står dagens møder og filmninger, dine opgaver (også dem, der er gået over tid), kontrakter, der venter på underskrift, og dine deals, der mangler et næste skridt. Tryk på en, så kommer du ind på dealen. Du ser kun dine egne.",
    screenshotUrl: "/news/min-dag.png",
  },
  {
    minutesAgo: 1,
    title: "Prognose og Budget: næste år regnet ud fra jeres egne tal (admin)",
    body: "Under Virksomheden er der to nye sider til admins.\n\nPrognose regner året ud nedefra: møder, nye kunder, kunder og penge. Tallene kommer fra jeres historik i Arpo (lukkerate, priser, opsigelser, tid til salg og sæson), og I kan rette dem og se året ændre sig med det samme. Der er tre scenarier, forsigtig, realistisk og ambitiøs. Gem et som årets prognose, så kan I hver måned se, om I er foran eller bagud. Præsentér planen viser det hele som slides til et møde.\n\nBudget holder udgifterne op mod prognosen: resultatet, pengene på kontoen og hvornår I tjener penge. Alle beløb er uden moms.",
    screenshotUrl: "/news/prognose.png",
  },
  {
    minutesAgo: 0,
    title: "Tours i gang: sælgerne kan følge med i de tours, vi bygger",
    body: "Under Online kunder er der en ny fane, Tours i gang. Her står alle tours, der ikke er ude endnu: hvor langt de er (I gang, Sendt til gennemgang, Godkendt af kunden), hvem der bygger dem, hvornår de skal være klar, og hvornår de sidst er gemt. Man kan filtrere på status og søge på kunden.\n\n\"Se touren\" åbner den senest gemte version - kun til at kigge, der kan ikke ændres noget, og besøget tæller ikke med i kundens tal. Send den ikke til kunden, den er ikke færdig.",
    screenshotUrl: "/news/tours-i-gang.png",
  },
  {
    minutesAgo: 0,
    title: "Generator: se hvem der har sendt hvad - og hvordan det virker",
    body: "Under Sendt i Generator står mails og SMS'er nu samlet. Øverst kan I filtrere på hvem der har sendt (admins), mail eller SMS, og periode (7, 30 eller 90 dage eller alt).\n\nOver listen står tallene for det, der er valgt: hvor mange der er sendt, hvor mange mails der er åbnet (og hvor mange åbninger i alt), hvor mange links der er åbnet, og hvor mange minutter folk har gået rundt i touren. Sælgere ser deres egne, admins ser alle.",
    screenshotUrl: "/news/generator-sendt.png",
  },
  {
    minutesAgo: 0,
    title: "Touren måler meget mere - og kunden kan se det",
    body: "Touren måler nu også, hvor de besøgende selv kigger hen i hvert rum, hvilke videoer de starter (og hvor længe de ser dem), hvilke billeder de åbner, hvilke personer de trykker på, infobokse, holdplanen, Vej hertil, alle links ud af touren - og hvor Find vej fører dem hen, og om de når frem.\n\nPå kundesiden og rapportlinket er der to nye bokse: \"Det, de brugte i touren\" og \"Hvor de kigger længst rundt\" (stederne med rummets billede). I Resultater i editoren ser I det samme - og under \"Hvor folk kigger\" kan I dreje forhåndsvisningen præcis derhen, hvor folk kigger mest. Begge kan slås fra under Kundens rapport.\n\nHver måned kommer der også forslag til forbedringer af sig selv (i klokken), bygget på tallene - fx en ny rækkefølge i menuen. Husk at trykke \"Opdater alle udgivne tours\", så målingen kommer ud i de udgivne tours.",
    screenshotUrl: "/news/det-de-brugte.png",
  },
  {
    minutesAgo: 0,
    title: "Invitationslink: kundens folk tilføjer sig selv til kundesiden",
    body: "Under Kundens login på en deal (og i kundeoverblikket) kan en admin nu lave et invitationslink. Vælg rolle, hvor længe det gælder (7, 14 eller 30 dage), og hvor mange personer der må bruge det - og send linket til kunden.\n\nHver person skriver navn og e-mail og får så et login-link på mailen, så kun den, der har mailboksen, kommer ind. Linket vises kun én gang, når det laves, og kan stoppes når som helst. Hvem der har tilføjet sig, står som en note på dealen.\n\nEr kunden en kæde, gælder adgangen på hovedafdelingen også alle afdelinger - de får én kundeside, hvor de skifter mellem stederne. Det følger nu også med, når en afdeling kobles på eller af senere.",
    screenshotUrl: "/news/invitationslink.png",
  },
  {
    minutesAgo: 0,
    title: "Personer og \"Mød os\" i touren - og flere billeder i \"Se det i brug\"",
    body: "I tour-editoren er der en ny fane, Personer. Her laves hver person én gang - foto, navn, rolle, et par linjer om dem, et citat, hvad man kan spørge dem om, og hvor man møder dem i touren. Derefter vælges de bare fra listen på stedkort, i Vis mig rundt og på linjerne. Retter du et foto eller en rolle, skifter det overalt.\n\nPersonerne er også \"Mød os\": læg et menupunkt med linket #mod (knappen ligger i fanen), så kan gæsten se alle og åbne en profil med stort foto, citat og \"Se hvor du møder …\", der tager touren derhen. Et tryk på en person på et stedkort åbner også profilen.\n\n\"Se det i brug\" (Virtual staging) kan nu have flere billeder, der toner over i hinanden, og en tekst og en knap, når man trykker - fx billeder fra tidligere smagninger i et baglokale, der står tomt i touren.",
    screenshotUrl: "/news/mod-os.png",
  },
  {
    minutesAgo: 0,
    title: "Databehandleraftale er nu en del af kontrakten",
    body: "Alle nye kontrakter har nu et afsnit om databehandling og en databehandleraftale som Bilag 1 - på både dansk og engelsk. Den bygger på EU's standardaftale og beskriver kort, hvilke personoplysninger vi passer på for kunden (fx henvendelser fra kontaktformularen og personer på billeder), hvem vores underleverandører er, og hvad vi gør ved et brud.\n\nKunden skriver under på det hele på én gang, når kontrakten underskrives - der er ikke noget ekstra at sende. Spørger en kunde efter en databehandleraftale, kan du svare, at den er med i kontrakten. Kontrakter, der allerede er sendt eller underskrevet, er ikke ændret.",
    screenshotUrl: "/news/databehandleraftale.png",
  },
  {
    minutesAgo: 0,
    title: "Ringelisten som regneark: \"Sheet\"-visning med noter",
    body: "På Ringelisten kan du nu skifte mellem \"Kort\" og \"Sheet\". Sheet viser hele listen som et regneark: én række pr. lead med firma, kontakt, telefon, e-mail, hjemmeside, område, adresse, telefonsvar, seneste note og CVR.\n\nKlik på en celle og skriv - Enter gemmer og går ned, Tab går til højre, piletasterne flytter, og Esc fortryder. I kolonnen \"Seneste note\" skriver du en ny note fra opkaldet direkte i cellen, og den gemmes på dealen. Linjen øverst viser hele indholdet af den valgte celle, så en lang note kan læses.\n\n\"Telefonsvar\" sidder på hver række, og \"Mere\" åbner leadets kort under rækken med Book møde, Ring tilbage, Tabt og produkter. Arpo husker på din computer, hvilken visning du sidst brugte.",
    screenshotUrl: "/news/ringeliste-sheet.png",
  },
  {
    minutesAgo: 0,
    title: "Generator: få et oplæg til kundens tour - og vis kundeportalen som eksempel",
    body: "Under Salg → Generator → Mail er der nu \"Få et oplæg til touren\". Skriv kundens hjemmeside (og evt. noter fra samtalen), og nextviewAI laver en idé til deres tour på cirka et minut: et billede af velkomsten på en telefon i kundens egne farver og logo, med deres egne steder på fliserne - og idéen i få sætninger med de tre funktioner, der giver mest mening for dem. Du får et link, kunden kan åbne (det kan kun læses), og en mail at sende det med. Oplæggene gemmes under \"Teamets oplæg\", og den, der lavede et, kan slette det igen - så virker linket ikke længere.\n\nPå den nye fane Kundeportal kan du vise, hvordan kundeportalen ser ud: med en af vores eksempel-tours og opdigtede tal - forside, statistik, koden til hjemmesiden og tips. Godt til mødet eller en skærmdeling.\n\nSikkerhed: kun teamet kan lave oplæg (højst 10 i timen pr. sælger) og se eksempel-portalen. Oplæggets link er langt og tilfældigt, kan kun læses og findes ikke af søgemaskiner. Eksempel-portalen læser ingen rigtig kundes tal, kontrakt, brugere, rettelser eller lodtrækninger.",
    screenshotUrl: "/news/tour-oplaeg.png",
  },
  {
    minutesAgo: 0,
    title: "Gør mig klar til møde: nextviewAI forbereder dig til mødet ud fra kalenderen",
    body: "Under Salg → Generator → Spørg er der nu \"Gør mig klar til møde\". Du ser dine kundemøder fra kalenderen de næste tre uger - både dem, der er booket i Arpo, og dem, der kun ligger i Google Kalender (\"Alle møder\" viser hele teamets). Vælg et møde, skriv evt. hvad du særligt vil have styr på, og tryk \"Gør mig klar\".\n\nnextviewAI læser det, vi ved om kunden i Arpo (noter og mails), kundens hjemmeside, og søger på nettet efter nyt om stedet, dem du skal mødes med, og hvad de poster på Facebook, Instagram og LinkedIn. Efter 1-3 minutter får du: kort om kunden, hvem du mødes med, hvad de har gang i, vinklen du skal sælge ind på (med en åbningssætning), de funktioner der giver mening for dem og hvordan du siger det, kunder du kan nævne, gode spørgsmål, de indvendinger de sandsynligvis kommer med - med svar - og en plan for mødet. Kilderne står nederst.\n\nForberedelsen gemmes, så du og dine kolleger kan åbne den igen (\"forberedt ✓\" på mødet), og med \"Gem som note på dealen\" ligger den ved kunden. Tjek altid fakta fra nettet, før du bruger dem.\n\nSikkerhed: kun teamet kan bruge det, højst 15 forberedelser i timen pr. sælger, og mødet slås altid op i kalenderen på serveren. Personer slås kun op professionelt (rolle og offentlige udtalelser) - aldrig privatliv. Alt fra hjemmesider og nettet bruges kun som data.",
    screenshotUrl: "/news/moedeforberedelse.png",
  },
  {
    minutesAgo: 0,
    title: "Kontrakten: vælg om aftalen forlænges automatisk - og send den til en mere til gennemsyn",
    body: "Når du laver kontrakten på en deal, er der to nye valg.\n\n\"Forlænges automatisk\" er slået til som altid. Slår du det fra, står der i kontrakten, at aftalen ophører ved bindingsperiodens udløb (uden opsigelsesvarsel). Arpo sætter så aftalens ophør til bindingsperiodens slut, når kunden er gået live, stopper faktureringen dér, og du får en opgave 3 måneder før: \"Aftalen med … udløber … - tal med dem om at forlænge.\"\n\n\"Send også til gennemsyn\": skriv navn og e-mail på en person mere - fx en kollega eller chef hos kunden. De får kontrakten som PDF til gennemlæsning i en mail fra din egen Gmail, med besked om, at kontrakten til underskrift er sendt til kontaktpersonen. Det er stadig kun kontaktpersonen, der skriver under i DocuSeal.",
    screenshotUrl: "/news/kontrakt-forlaengelse.png",
  },
  {
    minutesAgo: 0,
    title: "Spørg nextviewAI: svar på spørgsmål om systemet - og hjælp til indvendinger",
    body: "Under Salg → Generator er der en ny fane: Spørg. Her kan nye og erfarne sælgere spørge nextviewAI om alt fra \"Hvad koster en tour?\" og \"Hvordan virker Find vej?\" til \"Hvilke kunder kan jeg vise en efterskole?\" - og få hjælp, når kunden siger \"Det er for dyrt\", \"Vi har allerede billeder\" eller \"Vi skal lige tænke over det\". Ved en indvending får du et forslag til, hvad du kan sige: anerkend, et spørgsmål der finder den egentlige grund, svaret med funktioner og en kunde i samme branche, og næste skridt.\n\nnextviewAI svarer kun ud fra vores egne ord: det nye nextview360.dk (funktioner, priser og FAQ), tour-drejebogen, alle indlæg her på Nyheder, de kunder der er online, og teamets egne svar. Ved den ikke noget, siger den det - den opfinder ikke priser, tal eller kunder.\n\nEr et svar godt, så tryk \"Gem i FAQ\" - du kan rette det, før du gemmer. Teamets FAQ står ved siden af (spørgsmål og indvendinger, med søgning), og nextviewAI bruger de gemte svar først næste gang. Den, der har gemt et svar, eller en admin, kan rette og slette det.\n\nSikkerhed: kun teamet kan bruge fanen, højst 60 spørgsmål i timen pr. sælger, og af kundedata får nextviewAI kun navn, branche, by og tour-link på de kunder, der er online (plus det, du selv skriver i spørgsmålet).",
    screenshotUrl: "/news/salgshjaelp.png",
  },
  {
    minutesAgo: 0,
    title: "Send et eksempel på SMS, mens du snakker med kunden - og se, når de kigger",
    body: "Under Salg hedder Mailgenerator nu Generator, med to faner: Mail og SMS. På SMS skriver du kundens navn og mobilnummer, vælg en af vores eksempel-tours, tjek teksten (du ser SMS'en, som kunden får), sæt hak i \"Kunden har sagt ja til at få en SMS\" og send. Kunden får sit eget link til touren: den åbner med en gennemgang af funktionerne - og \"Se det hele i aktion\", hvor touren selv viser dem - og slutter med dit navn, telefon og mail.\n\nNår kunden åbner linket, får du en notifikation i klokken med det samme (\"… kigger på jeres eksempel lige nu\") - et godt tidspunkt at ringe. Mailen kan også sende vores egne tours som fremvisningslinks (slået til som standard) - så får modtageren gennemgangen, og du får besked, når de kigger. Nederst på SMS-fanen står alt, der er sendt, og om det er åbnet; hvad de så, står på touren under Del og udgiv → Fremvisning til nye kunder. Admin kan sende alle tours; sælgere de udgivne og dem, der er slået til med \"Kan sendes som eksempel\" samme sted.\n\nIndtil SMS fra Arpo er sat op, åbner knappen SMS'en på din egen telefon med teksten udfyldt - linket spores på samme måde. Sikkerhed: kun teamet kan sende, kun til danske mobilnumre, kun når kunden har sagt ja, og højst 40 om dagen pr. sælger. Linket kan kun læse touren, kontaktformularen sender ikke noget, og jeres egne åbninger tæller ikke.",
    screenshotUrl: "/news/send-eksempel.png",
  },
  {
    minutesAgo: 0,
    title: "Nye roller i Arpo: Filmer og Udvikler - og tours med deadline",
    body: "Alle medarbejdere kan nu være i Arpo med hver sin rolle under Brugere: Admin (alt), Sælger (som i dag), Filmer og Udvikler. En person kan have flere roller, fx både Filmer og Udvikler. Nye medarbejdere oprettes uden adgangskode og logger ind med Google på deres arbejdsmail.\n\nEn Udvikler ser kun de tours, der er givet til dem. I tour-editoren under Generelt vælger admin en udvikler og en deadline, og udvikleren ser deadlinen i sin tour-liste (orange de sidste 3 dage, rød når den er overskredet). Udvikleren kan bygge, bruge nextviewAI, sende til gennemgang og udgive nye versioner - og se kundeportalen, som kunden ser den, for de kunder, de arbejder på. At sætte kunden Live (som starter faktureringen) gør admin eller sælger. En Filmer får siden \"Mine filmninger\": de filmninger, de er sat på, med tid, adresse og hvem de skal møde.\n\nSikkerhed: Filmer og Udvikler ser aldrig tal, priser, provision, fakturaer eller kontrakter. Det er lukket som udgangspunkt: alt, der fandtes før rollerne, kræver Admin eller Sælger, og rollen tjekkes for hver eneste side i Arpo (også når man klikker rundt inde i Arpo) og i hver handling på serveren - en udvikler kan ikke åbne eller ændre en tour, der ikke er givet til dem, heller ikke ved at skrive adressen. Ændres en rolle, gælder det med det samme.",
    screenshotUrl: "/news/team-roller.png",
  },
  {
    minutesAgo: 0,
    title: "Kunderne kan selv invitere deres udvikler og kolleger - med roller",
    body: "På kundesiden er der en ny fane, Brugere. Her kan kundens ejer invitere fx sin webudvikler eller en kollega med en af fire roller: Ejer (alt), Medarbejder (tours, statistik, koder og rettelser - og godkendelse, hvis det krydses af), Udvikler (koden til hjemmesiden, placering og forhåndsvisning) eller Kun tal. Før de sender, står der præcis, hvad personen får adgang til - og hvad ikke. En udviklers adgang stopper af sig selv efter 30 dage (eller 7 dage / altid).\n\nDen inviterede får en mail med et login-link (ingen kodeord), og kan fjernes igen med ét klik - det virker med det samme. På deal- og kundesiden i Arpo kan I se hver brugers rolle, og hvem der inviterede dem, og I kan slå \"Kundens ejere må selv invitere brugere\" fra pr. kunde.\n\nSikkerhed: rollen tjekkes på serveren på hver side og hver handling (kontrakten, godkendelse, placering, rettelser), kun en ejer kan invitere, ingen kan give mere, end de selv har, adgang I har givet i Arpo kan kun I fjerne, og der er højst 10 brugere pr. kunde og 10 invitationer i timen. Alle der havde adgang før, er Ejer - så for dem er intet ændret.",
    screenshotUrl: "/news/brugere-og-roller.png",
  },
  {
    minutesAgo: 0,
    title: "nextviewAI finder stedet til touren på kundens hjemmeside - og viser, hvordan det ser ud",
    body: "På kundesiden under \"På hjemmesiden\" skriver kunden nu bare adressen på deres hjemmeside. nextviewAI læser forsiden og de vigtigste sider fra menuen (fx om stedet, overnatning og kontakt) og foreslår op til 3 steder til touren: hvilken side, hvor på siden og hvorfor, i hvilken størrelse, en overskrift - og om touren skal starte et bestemt sted (fx inde i hytten på siden om hytterne).\n\nHvert forslag kommer med et billede af kundens egen side med touren sat ind - på computer og på mobil - og koden klar til at kopiere. Vi kan se, hvad siden er lavet i (WordPress, Wix, Squarespace, Shopify, Webflow m.fl.), og viser trinene til netop det system.\n\nSikkerhed: kun kunden selv (for egne tours) eller teamet kan bruge den, siden åbnes kun, hvis den er en offentlig hjemmeside (alt, siden henter, tjekkes), og koden laves altid af os - ikke af AI'en. Et svar gemmes et døgn, og der er en grænse for, hvor mange gange man kan spørge i timen.",
    screenshotUrl: "/news/touren-paa-jeres-hjemmeside.png",
  },
  {
    minutesAgo: 0,
    title: "\"Det kan jeres tour\" - når kunden åbner gennemgangen første gang",
    body: "Når kunden åbner linket til gennemgang første gang, viser touren nu, hvad den kan: et kort pr. smart funktion, der faktisk er i netop deres tour - luftfotoet med punkter, \"Vis mig rundt\" (hver rundvisning), historier, Find vej, live data, stedkort, \"Hvor langt har du til os?\", en dag på stedet, søgning og sprog. Hvert kort har en lille animation af, hvordan funktionen ser ud, og en knap \"Prøv det\", der starter den direkte i touren.\n\nKortene er i tourens egne farver og på tourens sprog. Krydser kunden \"Vis ikke igen\" af, kommer de ikke igen på den computer eller telefon. Det er kun på gennemgangslinket - besøgende på den udgivne tour ser dem ikke.",
    screenshotUrl: "/news/det-kan-jeres-tour.png",
  },
  {
    minutesAgo: 0,
    title: "Tours på mobil - også på tværs - og \"Tjek touren\" før gennemgang",
    body: "Touren er gjort bedre til mobil: stedkortene er mindre og skalerer med telefonen (en lille iPhone får et mindre kort end en Pro Max), og under Stedkort kan I vælge Lille, Mellem eller Stor. Holdes telefonen på tværs, bliver alt oven på touren mindre (velkomst, menu, guidekort, knapper), så man kan se touren - før fik man computerens store udgave på en lav skærm. \"Find vej\" ligger ikke længere oven i \"Tilbage til luften\" inde i touren.\n\nUnder Gennemgang tjekker \"Tjek og send til gennemgang\" touren først: er den hurtig (360°-billedernes mindre kopier, store billeder), findes alle steder i scanningen, virker linkene, finder live data noget, er oversættelserne færdige - og nextviewAI kommer med et par punkter, en besøgende ville støde på. Derefter sender I, eller retter først.\n\nOgså: live data viser æ, ø og å rigtigt (\"Søndag\" i stedet for \"S&oslash;ndag\"), og bliver en side i pop-up'en ved med at spørge om cookies (iPhone gemmer ikke valget i en ramme), tilbyder touren at åbne den i en ny fane.",
    screenshotUrl: "/news/mobil-og-tjek.png",
  },
  {
    minutesAgo: 0,
    title: "Kunden vælger størrelsen på touren - og ser, hvor den er vist",
    body: "På kundesiden under \"På hjemmesiden\" kan kunden nu selv vælge, hvor stor touren skal være på deres side: bred, høj, fast højde (med en skyder) eller hele skærmen. En lille side tegnet i målestok viser, hvor meget touren fylder - på computer og mobil, med en streg for hvor langt man ser uden at scrolle. Koden, de kopierer, laves i den størrelse.\n\nNederst står \"Her er touren vist\": de sider, hvor touren er sat ind og er blevet åbnet de sidste 90 dage, hvornår senest og hvor mange besøg. Vi ser det samme i tour-editoren under Del og udgiv. Samtidig tæller statistikken nu også besøg i touren, når den er sat ind på kundens hjemmeside (før talte kun besøg, hvor touren blev åbnet direkte).",
    screenshotUrl: "/news/touren-paa-hjemmesiden.png",
  },
  {
    minutesAgo: 0,
    title: "Flere rundvisninger i samme tour",
    body: "En tour kan nu have flere \"Vis mig rundt\" - fx én for hele skolen og én pr. linjefag (Padel, Ridning …). Hver rundvisning har sit eget navn, sine egne stop, tekster, stemme og tempo.\n\nI editoren under Vis mig rundt vælger du øverst, hvilken rundvisning du retter, eller trykker \"+ Ny rundvisning\". Menuen i touren får en knap til hver, en velkomstflise kan starte en bestemt, og ethvert link \"#rundvisning:<navn>\" (en knap, et menupunkt, docken) starter den. Under Resultater kan du se, hvor mange der starter og gennemfører hver af dem. nextviewAI kan også lave dem - fx én pr. linjefag.",
    screenshotUrl: "/news/flere-rundvisninger.png",
  },
  {
    minutesAgo: 0,
    title: "Mailgenerator under Salg",
    body: "Under Salg → Mailgenerator skriver nextviewAI et mailforslag ud fra et par linjer: hvem den er til, hvad I talte om, og om det er efter et møde, en første henvendelse, et tilbud eller en opfølgning. En deal er valgfri - vælger du en, udfyldes navn, firma og e-mail.\n\nSkriv prisen ind (etablering, månedlig pris, afdelinger, binding og betingelser), så kommer den med - præcis som du har skrevet den, for prisen sættes ind af Arpo og ikke af AI'en. Du kan også vælge op til 3 tours, som kunden kan se, og linkene kommer med.\n\nRet i forslaget, tryk \"Kortere\", \"Mere personlig\" osv., eller skriv selv, hvad der skal laves om. Send den fra din egen Gmail (med en deal ligger den på dealen) eller kopiér den. Den skriver som en sælger, ikke som en reklame - og den lærer: de mails, I sender herfra, bruges som eksempler næste gang, også dét I har rettet.",
    screenshotUrl: "/news/mailgenerator.png",
  },
  {
    minutesAgo: 0,
    title: "Salg pr. måned på Provision",
    body: "Øverst på Provision kan sælgerne nu se, hvad de har solgt måned for måned: antal salg, etablering solgt, MRR solgt og provision - med den valgte måned som kort øverst (og hvor meget det er op eller ned i forhold til måneden før) og de seneste 12 måneder i en tabel med totaler. Klik på en måned for at se den.\n\nSom sælger ser du kun dine egne salg. Som admin kan du se alle samlet, hvem der solgte hvad i måneden, eller vælge én sælger. Tallene tælles som i målene: salgsdatoen, dealens sælger, MRR = den månedlige pris.",
    screenshotUrl: "/news/salg-pr-maaned.png",
  },
  {
    minutesAgo: 0,
    title: "Ny besøgsrapport - og kunden vælger selv, hvor tit",
    body: "Besøgsrapporten er lavet helt om. For kunder med tours i Arpo bygges den nu af vores egne tal - de samme som på kundens side - og den viser tydeligt, hvad touren gør for dem: antal besøg (og hvordan det går ift. perioden før), hvor mange timer de besøgende tilsammen har brugt i touren, hvor mange der gik videre til booking eller kontakt, det mest besøgte sted, hvor de blev længst, hvad de valgte i menuen og åbnede, og flere tours side om side. Kun det, touren er sat til at dele med kunden, kommer med.\n\nMailen viser nu de vigtigste tal direkte i selve mailen med en knap til kundens side, så værdien ses uden at åbne PDF'en. Rapporten dækker den periode, den sendes for (1, 2 eller 3 måneder).\n\nKunden kan selv vælge på sin side under Statistik → \"Statistik på mail\": hver måned, hver 2. måned, hver 3. måned eller ikke på mail. I kan stadig ændre det på dealen. Kunder, hvis tours stadig kun ligger på explore, får den gamle rapport.",
    screenshotUrl: "/news/besoegsrapport.png",
  },
  {
    minutesAgo: 0,
    title: "\"Find din plads\" og gåafstande på luftfotoet",
    body: "Tours med luftfoto kan nu have \"Find din plads\": gæsten svarer på et par spørgsmål (fx hvem kommer, hvad bor I i, hvad er vigtigst), og touren flyver hen til det sted, der passer bedst, med \"Bedst til jer\", andre gode bud og Book-knappen. Spørgsmålene og hvilke steder der passer til hvert svar sættes under Luftfoto og kort → Find din plads. Der er også færdige camping-spørgsmål.\n\nPunkterne kan også have gåafstande (\"2 min til stranden\"). De står på kortet, og når et punkt er åbent, tegnes stregerne til stederne på billedet.\n\nOgså nyt: luftfotos og 360°-billeder fra de første prototyper (fx Hals) kan gøres redigerbare med ét klik, \"Ret med AI\" beholder nu fuld skarphed alle steder, hvor intet blev ændret, og punkternes billeder vises hele.",
    screenshotUrl: "/news/find-din-plads.png",
  },
  {
    minutesAgo: 0,
    title: "Ny tour med nextviewAI: se planen, før den bygger",
    body: "Når I laver en ny tour med nextviewAI, bygger den ikke længere med det samme. Først fortæller den, hvad den vil bygge og hvorfor: hvem touren er til, hvordan den starter, menupunkterne i rækkefølge, hvilke historier og stedkort den bruger (og fravælger), hvordan touren sælger, og hvad I selv skal gøre bagefter. Er der noget, den er i tvivl om, spørger den.\n\nSkriv rettelser under planen og tryk \"Lav planen om\" - så retter den planen og beholder resten. Når planen er god, trykker I \"Byg touren efter planen\", og den bygger præcis det, I har godkendt.",
    screenshotUrl: "/news/ai-plan.png",
  },
  {
    minutesAgo: 0,
    title: "Vejret på luftfotoet - lige nu og måned for måned",
    body: "En tour med luftfoto kan nu vise vejret, hvor stedet ligger: en lille knap nederst med graderne lige nu. Trykker man på den, ser man vejret i dag (sol/regn, vind, solopgang og solnedgang) - og kan vælge en måned og se, hvordan den typisk er: temperatur, varmeste dag, soltimer, regn og vind. Godt for fx campingpladser og hoteller, hvor gæsterne planlægger, hvornår de skal komme.\n\nTallene kommer fra DMI (vejret nu, og gennemsnittet af de sidste 10 år for måneden). Slås til i tour-editoren under Luftfoto og kort → Vejret, hvor man skriver byen.",
    screenshotUrl: "/news/vejret.png",
  },
  {
    minutesAgo: 0,
    title: "Send touren til gennemgang hos kunden",
    body: "I tour-editoren under Feedback er der nu \"Send til gennemgang\": kunden får en mail fra lasse@ med et link til touren, hvor de går rundt, trykker \"Giv feedback\" der, hvor noget skal rettes, og \"Godkend\", når de er tilfredse. Har kunden adgang til kundesiden, kommer den med i mailen - og under Rettelser kan de også se touren, skrive rettelser og godkende. Touren kan sendes, før den er udgivet.\n\nI editoren står der, hvornår den er sendt, om kunden har godkendt, og hvor mange rettelser der er åbne. Hører I ikke noget, kan I sende en påmindelse - eller trykke \"Godkend selv\". Godkender kunden, får I en mail. Efter en godkendelse kan I sende touren til en ny gennemgang. Udgiv virker som før og venter ikke på kunden.",
    screenshotUrl: "/news/gennemgang.png",
  },
  {
    minutesAgo: 0,
    title: "Kundeoverblik: alt om en kunde på én side",
    body: "Klik på en kunde under \"Live kunder\" (eller \"Kundeoverblik\" på dealen), og du får alt samlet: kontaktinfo, aftale og betaling, fakturaer med status (betalt, sendt, forfalden), kundens tours med besøg de sidste 30 dage, hvem der kan logge ind på kundesiden - og hvornår de sidst gjorde det.\n\nNederst er en tidslinje med alle mails og hændelser, nyeste først: velkomstmail, login-links, fakturaer sendt og betalt, Betalingsservice-træk, statistikrapporter (og om de er åbnet), kontrakten og mails fra dealen. Admins kan trykke \"Se kundesiden som kunde\" og se præcis det, kunden ser.",
    screenshotUrl: "/news/kundeoverblik.png",
  },
  {
    minutesAgo: 1,
    title: "Gør kunden live direkte fra touren",
    body: "Øverst under \"Del og udgiv\" i tour-editoren er der nu én knap: \"Udgiv touren endelig og gør kunden live\". Den lægger touren ud på tour.nextview360.dk, giver kontaktpersonen login til kundesiden, sætter dealen Live og sender velkomstmailen - nu med en kort introduktion til kundesiden og en knap til at logge ind. Mangler filmtiden, beder den om den først.",
    screenshotUrl: "/news/goer-kunden-live.png",
  },
  {
    minutesAgo: 15,
    title: "Se om kunden har åbnet din mail",
    body: "Mails du sender fra en deal (via skabelon-knappen) spores nu - under \"E-mail på dealen\" på dealens side kan du se en grøn \"Åbnet\"-badge, så snart kunden har åbnet mailen. Hold musen over badgen for at se hvor mange gange den er åbnet, og hvornår den blev åbnet første gang. Har den ikke en badge endnu, er den bare ikke åbnet af kunden endnu.",
    screenshotUrl: "/news/email-tracking.png",
  },
  {
    minutesAgo: 10,
    title: "Send mails med gemte skabeloner",
    body: "Når du skriver en mail til en kunde fra dealens side, kan du gemme den som en skabelon i stedet for at skrive den samme tekst forfra hver gang. Næste gang vælger du bare skabelonen i dropdown'en øverst i mail-boksen, og teksten sættes ind automatisk - du kan stadig redigere den før du sender. Skabelonerne kan også administreres samlet under Indstillinger → E-mail-skabeloner, hvis du vil rydde op eller lave nye uden at tage udgangspunkt i en konkret mail.",
    screenshotUrl: "/news/email-templates.png",
  },
  {
    minutesAgo: 2,
    title: "Ny side: Ringeliste",
    body: "Erstatter WhatsApp-tråden vi plejer at sende links i på ringedage. Gå til \"Ringeliste\" i menuen, og indsæt links - CVR-opslag, Facebook-sider, almindelige hjemmesider, eller bare et navn - ét pr. linje i boksen øverst. De bliver automatisk til rigtige leads: et CVR-link slår firmaet op i registret, en almindelig hjemmeside bliver scannet for navn/telefon/ejer, og en Facebook-side får et gæt på navn ud fra linket.\n\nOpret en ny liste for hver ringedag (\"+ Ny liste\"), så du kan skifte mellem dagens liste og tidligere lister. Under listen ser du en ring-kø med kun de leads der stadig mangler at blive ringet til - klik \"❌ Tabt\" eller \"📅 Book møde\" for at opdatere med det samme, uden at åbne dealen. Du kan også rette et gættet navn direkte i køen (blyant-ikonet), tilføje et telefonnummer (vises som en grøn markeret badge, når det er gemt) og tilføje et produkt med ét klik.",
    screenshotUrl: "/news/ringeliste.png",
  },
  {
    minutesAgo: 0,
    title: "Book møde på ét trin - lige ved firmanavnet",
    body: "Før krævede det at åbne \"Stadie\"-dropdownen langt nede i redigeringsformularen, vælge \"Møde booket\", udfylde et mødedato-felt der først dukkede op der, gemme hele formularen - og så separat åbne \"Send kalender invitation\" for rent faktisk at give kunden/kollegaer besked. Akavet, især midt i et telefonopkald.\n\nNu er der en lilla \"Book møde\"-knap lige ved siden af firmanavnet øverst på dealens side. Klik den, vælg dato/tid, lad kryds-feltet \"Send kalenderinvitation med det samme\" stå som det er (sat til som standard) - dealen rykker med det samme til Møde booket, og kalenderinvitationen sendes i samme trin. Virker uanset hvilket stadie dealen kommer fra. Den gamle \"Send kalender invitation\"-knap findes stadig, hvis du vil tilføje en kollega eller en besked bagefter.",
    screenshotUrl: "/news/book-meeting.png",
  },
  {
    minutesAgo: 0,
    title: "Stats-siden som kort i stedet for en bred tabel",
    body: "\"Live kunder\"-tabellen på Stats krævede før vandret scroll for at nå alle felter (MP-Skin nummer, CC, interval, sprog, næste afsendelse). Hver kunde er nu et kort i stedet, med felterne i et grid der bare bryder om på mindre skærme - intet scroll nødvendigt.\n\nSamtidig kan \"PDF\"-knappen nu downloade en samlet rapport for en kunde med sammenkoblede afdelinger (ligesom \"Send samlet\" allerede gjorde for mail) - den spørger om du vil have alle med, eller kun den ene. Og selve PDF-genereringen kører nu i baggrunden i stedet for at låse knappen: tryk \"PDF\", og den dukker op i nederste højre hjørne når den er klar, i stedet for at vente på en frossen knap i op til et minuts tid.",
    screenshotUrl: "/news/stats-cards.png",
  },
  {
    minutesAgo: 0,
    title: "Lead-filtre kan nu fodre direkte til en ringeliste",
    body: "Et filter under Leadgeneration kan sættes til automatisk at tilføje sine fundne leads som deals på en ringeliste, i stedet for at de bare samler sig under \"Fundne leads\" og skal tilføjes én for én. Åbn \"Redigér\" på et filter, og vælg under \"Ringeliste (automatisk)\": enten \"Opret ny liste hver dag\" (så dagens fund lander i en frisk liste, klar til at ringe på), eller en bestemt eksisterende liste. Gælder både den daglige automatiske kørsel og et manuelt \"Kør nu\".",
    screenshotUrl: "/news/auto-ringeliste.png",
  },
  {
    minutesAgo: 0,
    title: "Fundne leads er nu grupperet pr. filter",
    body: "\"Fundne leads\" under Leadgeneration viste før alle filtres fund i én lang, blandet liste. Nu får hvert filter sin egen navngivne liste med eget antal - opret fx et filter kaldet \"Nye leads dagligt\" uden branche/område-begrænsning, så det selv kører CVR-registret igennem hver dag, og dets fund samler sig overskueligt for sig selv. Hver liste har sin egen \"Tilføj alle til ringeliste\"-knap, så du kan tilføje en hel dags fund til den valgte ringeliste med ét klik i stedet for én for én.",
    screenshotUrl: "/news/fundne-leads-grouped.png",
  },
  {
    minutesAgo: 0,
    title: "Sæt mål for flere perioder - ikke kun denne måned",
    body: "\"Mål\" på forsiden (tidligere \"Mål denne måned\") kan nu sættes for \"Denne måned\", \"Dette kvartal\", \"Resten af året\" eller \"Hele året\" - vælg bare perioden i dropdown'en, når du opretter et mål. Et mål forsvinder automatisk fra listen, når dets periode er omme, så den ikke bliver stående og vise forældet fremgang.\n\nDer er også en ny målmetrik: \"Solgt i alt\" - den matcher dashboardets egen \"Solgt i alt\"-boks (alle aktive kunders fulde kontraktværdi, ikke kun det der er solgt inden for perioden), så fx et \"Resten af året\"-mål på 1,5 mio. kr. viser jeres reelle status med det samme, i stedet for at starte ved 0 kr.",
    screenshotUrl: "/news/goal-periods.png",
  },
  {
    minutesAgo: 0,
    title: "Se om kunden har åbnet jeres stats-rapport",
    body: "Under hver kunde på Stats-siden (og i kundens afsendelses-historik) kan du nu se en grøn \"Åbnet\"-badge, så snart kunden har åbnet den e-mail de fik med deres besøgsrapport - eller en grå \"Ikke åbnet\", hvis den stadig ligger ulæst. Virker for både automatiske og manuelle afsendelser. Hold musen over badgen for at se præcis hvornår den blev åbnet første gang.",
    screenshotUrl: "/news/report-open-tracking.png",
  },
  {
    minutesAgo: 0,
    title: "Vedhæft filer når du sender mails fra en deal",
    body: "Mail-boksen på dealsiden har nu et \"Vedhæft filer\"-felt, så du kan sende fx et tilbud eller nogle billeder direkte med mailen i stedet for at skulle sende det separat. Vælg én eller flere filer, se dem listet med størrelse lige under, og fjern en igen med krydset hvis du fortrød. Op til 25 MB i alt pr. mail (Gmails egen grænse).",
    screenshotUrl: "/news/email-attachments.png",
  },
  {
    minutesAgo: 0,
    title: "Indsæt et Pocket-link - få hele mødereferatet automatisk",
    body: "\"AI-mødenote\"-feltet på en deal kan nu tage imod et rent Pocket-delelink (fra heypocket.com) i stedet for at du selv skal kopiere teksten ind. Indsæt linket alene og tryk \"Gem mødenote\", så henter den automatisk det hele i baggrunden - summary, to-dos og den fulde transskription, uanset hvilken fane der tilfældigvis er åben på Pocket-siden.\n\nNoten vises som én kompakt linje med mødets titel og en \"Åbn hele referatet\"-knap, så den ikke fylder resten af dealens noter ud - men hele referatet er stadig ét klik væk.",
    screenshotUrl: "/news/pocket-integration.png",
  },
  {
    minutesAgo: 0,
    title: "Fundne leads viser nu også virksomheder, der allerede er tilføjet",
    body: "Før forsvandt en virksomhed helt fra et filters liste under \"Fundne leads\", hvis et andet filter havde fundet den først, eller den allerede var en deal - \"Kør nu\" sagde bare \"fandtes allerede\". Nu står den på listen hos hvert filter, der finder den, med en gul besked om hvorfor: \"Allerede tilføjet til ringelisten …\", \"Findes allerede som deal (stadie)\" eller \"Afvist tidligere\".\n\nEr den allerede en deal, kan du åbne den direkte eller trykke \"Skjul\" for at fjerne den fra listen - dealen røres ikke. Tilføjer du en virksomhed fra én liste, forsvinder den kun fra den liste; står den også på et andet filters liste, får den beskeden dér. Samtidig kan \"Op til 1000 pr. kørsel\" nu også nå virksomheder længere nede i CVR, i stedet for at få de samme 1000 nyeste tilbage hver gang.",
    screenshotUrl: "/news/fundne-leads-already-added.png",
  },
  {
    minutesAgo: 0,
    title: "Importér en CSV-fil som fundne leads",
    body: "Har du en liste over fx alle højskoler med telefon, e-mail og hjemmeside, kan du nu lægge den ind under Leadgeneration → \"Fundne leads\" med knappen \"Importér CSV\". Filen bliver sin egen liste (opkaldt efter filen, men du kan give den et andet navn), og hver række kan tilføjes til ringelisten, tilføjes som deal eller afvises - præcis som et filters fund. \"Tilføj alle til ringeliste\" virker også.\n\nFilen skal bare have en \"Navn\"-kolonne. Telefon, Email, Hjemmeside, Adresse, Postnr, By og Land bruges, hvis de er der, og et CVR-nummer er ikke nødvendigt. Både semikolon og komma virker som skilletegn. Findes en virksomhed allerede som deal (samme navn eller e-mail), står den med en gul besked i stedet for at blive oprettet to gange.",
    screenshotUrl: "/news/csv-import.png",
  },
  {
    minutesAgo: 0,
    title: "Ny side: Leadindbakke - Deals-tavlen er nu til de deals, I arbejder på",
    body: "Alle leads, der kommer ind via ringelisterne (indsat på Ringeliste, eller tilføjet til en ringeliste fra Leadgeneration), lander nu i den nye \"Leadindbakke\" i menuen i stedet for at fylde Lead-kolonnen på Deals. Her kan du søge på navn, telefon, adresse og CVR, filtrere på ringeliste og sælger, og se dem som Ikke ringet, Kontaktet eller Tabt.\n\nSå snart der bookes et møde, rykker leadet selv over på Deals med alle noter og historik. Vil du arbejde videre med et lead før et møde (fx en der ikke havde tid lige nu), så tryk \"Flyt til Deals\" - enkeltvis eller for flere på én gang. Leads du selv opretter med \"+ Ny lead\" kommer stadig direkte på Deals.\n\nDublet-tjekket er også blevet skarpere: opretter du en deal med samme CVR, navn, kaldenavn eller adresse som en eksisterende - også én der ligger som Tabt i leadindbakken - får du en advarsel med link til den, så I ikke starter forfra på en, I allerede har ringet til.",
    screenshotUrl: "/news/leadindbakke.png",
  },
  {
    minutesAgo: 0,
    title: "Ny side: Betalingsservice - kunder kan betale via indbetalingskort og automatisk betaling",
    body: "En kunde kan nu sættes på Betalingsservice under \"Fakturaer\" på dealen (\"Betaling: Betalingsservice\"). Kunden får et fast kundenummer (fx NV00012) og får stadig sin faktura fra Dinero som før - men kvartalsfakturaen forfalder d. 1. i kvartalet og har teksten \"Beløbet opkræves via Betalingsservice - betal venligst ikke via bankoverførsel\". Kvartalsfakturaen til en Betalingsservice-kunde laves fra d. 1. i måneden før kvartalet, så den kan nå Betalingsservices frist. Etableringen sendes altid som en almindelig faktura, som kunden selv betaler.\n\nUnder Indstillinger → Betalingsservice ligger alle fakturaer, der venter på at blive opkrævet. \"Lav betalingsfil\" laver filen, som du downloader og uploader hos Betalingsservice - senest kl. 11 på 6.-sidste bankdag i måneden før (siden viser fristen). Når Betalingsservice sender resultatfilen tilbage, indlæser du den samme sted: betalte fakturaer markeres som betalt, også i Dinero (på mellemregningskontoen), og afviste eller tilbageførte står med rødt, så I kan rykke. Kunder uden aftale får indbetalingskort; når de tilmelder sig automatisk betaling i netbanken, opdateres de selv, når aftalefilen indlæses.",
    screenshotUrl: "/news/betalingsservice.png",
  },
  {
    minutesAgo: 0,
    title: "Skriv en årsag, når en deal markeres som tabt",
    body: "Når du markerer en deal som tabt - med \"❌ Tabt\" på ringelisten, \"Markér som tabt\" på dealen, ved at trække den til Tabt på Deals-tavlen eller ved at vælge Tabt i stadie-feltet - kommer der nu et felt, hvor du skriver hvorfor. Årsagen gemmes som en note på dealen (\"Tabt: ...\"), så den, der tager fat i kunden senere, kan se hvad der skete.",
    screenshotUrl: "/news/tabt-aarsag.png",
  },
  {
    minutesAgo: 0,
    title: "Møder booket denne uge - på forsiden",
    body: "Forsiden viser nu, hvor mange møder der er booket gennem systemet denne uge, og hvem der har booket dem, med en søjle for hver dag mandag til søndag. Hold musen over en søjle for at se dagens fordeling pr. sælger. Det tæller den dag, mødet blev booket - ikke den dag, mødet holdes.",
    screenshotUrl: "/news/moder-booket-uge.png",
  },
  {
    minutesAgo: 0,
    title: "Ring op direkte fra computeren",
    body: "Telefonnumre i Arpo kan nu klikkes - det grønne nummer på ringelisten, \"📞 Ring op\" ved telefonfeltet på dealen og numrene i Leadindbakke og Leadgeneration. Opkaldet går ud fra din egen mobil med dit eget nummer: på en Mac med iPhone (slå \"Opkald på andre enheder\" til på iPhonen, samme Apple-ID), og på Windows via Phone Link. Du taler i computerens mikrofon/headset. Blyanten ved nummeret på ringelisten retter nummeret.",
    screenshotUrl: "/news/ring-op.png",
  },
  {
    minutesAgo: 0,
    title: "Betalingsservice kører nu automatisk via SFTP",
    body: "Under Indstillinger → Betalingsservice kan Arpo nu selv sende betalingsfilerne til Mastercard og hente kvitteringer og resultater - uden at nogen skal logge ind med MitID. Opsætning én gang: skriv jeres UserID, tryk \"Generér SSH-nøgle\", download nøglefilen og upload den til postkassen i My File Transfer i browseren. Når der kommer en .OK-kvittering, kan du trykke \"Test forbindelse\".\n\nDerefter kører det én gang om dagen: med \"Lav og send betalingsfilen automatisk\" slået til laves og sendes filen selv, og betalinger og tilmeldinger fra Betalingsservice indlæses af sig selv - betalte fakturaer markeres som betalt, også i Dinero. Kvitteringer kan ses under \"Hentet fra postkassen\".",
    screenshotUrl: "/news/betalingsservice-sftp.png",
  },
  {
    minutesAgo: 0,
    title: "Alle kunder på Betalingsservice",
    body: "Alle kunder betaler nu via Betalingsservice, medmindre de er sat til \"Almindelig faktura\" på dealen - også nye deals. Under Indstillinger → Betalingsservice flytter \"Sæt alle kunder på Betalingsservice\" de nuværende kunder over én gang og giver dem et kundenummer. Listen viser, hvor mange der er tilmeldt, og hvem der mangler.\n\nEn ny kunde venter ikke på Betalingsservice: etableringen og første periode er almindelige fakturaer (FI/bankoverførsel) med tilmeldingsoplysningerne på, og først kvartalet efter opkræves via Betalingsservice - automatisk for dem, der er tilmeldt, ellers med indbetalingskort. Kontrakten har nu et felt, hvor kunden skriver sin fakturamail, som lægges ind på dealen af sig selv. Afviser en kunde en betaling i Betalingsservice, bliver fakturaen markeret med rødt, og der kommer en opgave på dealen om at rykke kunden.",
    screenshotUrl: "/news/alle-paa-betalingsservice.png",
  },
  {
    minutesAgo: 0,
    title: "Tilmeldingsmail til Betalingsservice",
    body: "Under Indstillinger → Betalingsservice kan I nu indsætte jeres BS Tilmeldingslink fra Mastercard Connect og sende en tilmeldingsmail fra lasse@nextview360.dk til alle kunder, der ikke er tilmeldt endnu - med en rød \"Tilmeld Betalingsservice\"-knap (MitID) og kundens eget kundenummer. \"Se mailen\" viser den først, og hver kunde i listen har sin egen \"Send mail\"-knap og kan se, hvornår den sidst blev sendt.\n\nAfdelinger, der faktureres samlet med en hovedkunde, står nu under hovedkunden i listen og bruger hovedkundens tilmelding. Linket kommer også på fakturaerne i stedet for betalingsservice.dk, hvor man ikke kan tilmelde sig.",
    screenshotUrl: "/news/tilmeldingsmail.png",
  },
  {
    minutesAgo: 0,
    title: "Log ind med Google",
    body: "Du kan nu logge ind i Arpo med din Google-arbejdskonto - tryk \"Log ind med Google\" på login-siden og vælg kontoen med samme e-mail som din Arpo-bruger. Så gælder Googles egen sikkerhed (fx 2-trinsbekræftelse) også for Arpo.\n\nNår alle har prøvet det, kan en admin under Brugere slå \"Kræv Google-login\" til - så virker adgangskoder ikke længere, og alle der er logget ind med adgangskode bliver logget ud og skal ind med Google.",
    screenshotUrl: "/news/google-login.png",
  },
  {
    minutesAgo: 0,
    title: "Ring tilbage - direkte fra ringelisten",
    body: "Siger kunden \"ring igen i næste uge\", så tryk den nye blå \"🔁 Ring tilbage\"-knap på ringelisten. Skriv en kort note og vælg dato og klokkeslæt - så opretter Arpo opgaven \"Ring tilbage til <firma>\" til dig på den dag, med tidspunktet og noten i beskrivelsen. Noten gemmes også på dealen, og leadet rykker videre til Kontaktet, så det ikke står og venter på listen - opgaven minder dig om det.",
    screenshotUrl: "/news/ring-tilbage.png",
  },
  {
    minutesAgo: 0,
    title: "Etablering først når kunden er tilfreds",
    body: "Har I lovet en kunde, at etableringen først faktureres, når produktet er leveret, og de har godkendt det? Fjern krydset i \"Etablering faktureres ved underskrift\", når I laver kontrakten - så står det i kontrakten (godkendt automatisk, hvis kunden ikke har påpeget konkrete mangler inden for 7 dage efter levering), og Arpo fakturerer ikke etableringen af sig selv.\n\nPå dealen står der så \"Etablering afventer kundens godkendelse\". Når kunden har godkendt, sætter I dealen Live - så faktureres etableringen ved næste fakturakørsel. På eksisterende deals kan I gøre det samme med knappen \"Vent til kunden har godkendt\" under Fakturaer, så længe etableringen ikke er faktureret endnu.",
    screenshotUrl: "/news/etablering-afventer.png",
  },
  {
    minutesAgo: 0,
    title: "Book filming - med kalenderinvitation til kunden",
    body: "Ved siden af \"Book møde\" på dealen er der nu en rød \"🎬 Book filming\"-knap. Vælg starttidspunkt, hvor mange timer optagelsen forventes at tage, og hvem der filmer (Lasse, Victor eller begge). Invitationen sendes fra din egen Google-kalender til kundens e-mail fra kontrakten - og til en ekstra adresse i \"Send også til\", fx pedellen eller forstanderen - med kundens adresse som sted.\n\nI invitationen står der, at vi kommer ud og optager på det aftalte tidspunkt, hvem der kommer, og hvad kunden skal have klar: pænt og ryddet op, døre låst op, lys tændt osv. Den skriver også, at kun starttidspunktet er gældende - sluttiden er kun et estimat, og vi tager selvfølgelig først hjem, når vi er færdige.\n\nSamtidig får hverken mødeinvitationer eller filming-invitationer længere et Google Meet-link på, så ingen tror, at mødet er online.",
    screenshotUrl: "/news/book-filming.png",
  },
  {
    minutesAgo: 0,
    title: "Velkomstmail når kunden sættes Live",
    body: "Når en kunde sættes Live første gang, får de nu automatisk en mail fra lasse@nextview360.dk: \"Velkommen til Nextview360 - vi har nu lavet alt det hårde arbejde, og det hele er klar til at arbejde for jeres virksomhed\", med links til det, vi har leveret, og deres hjemmeside, og at de er velkomne til at skrive eller ringe på 23 27 07 86, hvis de har brug for ændringer eller har spørgsmål.\n\nLinkene tages fra Ydelser på dealen (tour, hjemmeside osv.) - så sørg for, at de er udfyldt, inden I sætter kunden Live. Nederst under Ydelser kan I se mailen (\"Se mail\"), om den er sendt, og sende den (igen) i hånden. Mailen sendes kun én gang automatisk.",
    screenshotUrl: "/news/velkomstmail.png",
  },
  {
    minutesAgo: 0,
    title: "Kontrakt til kunder med flere lokationer",
    body: "Har kunden flere afdelinger, kan du nu lave én kontrakt med en tour til hver. Sæt flueben i \"Kunden har flere lokationer\" under Nextview360 Tour på kontraktsiden, og skriv navn, adresse, etablering og månedspris for hver lokation (\"+ Tilføj lokation\" for flere). Kontrakten viser en tabel med alle lokationerne og totalen, og fakturaerne og ydelserne på dealen får en linje pr. lokation, fx \"Nextview360 Tour - Aarhus\". Virker også på fritstående kontrakter.",
    screenshotUrl: "/news/flere-lokationer.png",
  },
  {
    minutesAgo: 0,
    title: "Kunderne får deres egen side med login",
    body: "Kunderne kan nu logge ind og se deres egen side: deres tours med de tal, vi deler, koderne til at sætte touren ind på deres hjemmeside, linket til at give feedback, den underskrevne kontrakt som PDF, og hvordan de får fat i os. Fakturaer kan de ikke se der - dem får de tilsendt som altid.\n\nGiv adgang under \"Kundens login\" på dealens side (kun admin): skriv kundens e-mail, og tryk \"Giv adgang og send mail\". Kunden får en mail fra lasse@nextview360.dk med et login-link. Der er ingen adgangskode - næste gang skriver kunden bare sin e-mail på login-siden og får et nyt link, der virker i 15 minutter. Har kunden afdelinger, får de adgang til dem alle. Under \"Kundens login\" kan du også se, hvornår de sidst var logget ind, sende linket igen eller fjerne adgangen.\n\nKunderne kan kun se deres egne ting og kan aldrig komme ind i Arpo. Samtidig er Arpo flyttet til /arpo, så hjemmesiden, login og Arpo kan ligge på samme adresse, nextview360.dk. Gamle links og bogmærker sender selv videre.",
    screenshotUrl: "/news/kundelogin.png",
  },
  {
    minutesAgo: 0,
    title: "Ny menu og en Health-side",
    body: "Menuen er delt i afsnit - Salg, Kunder, Tours, Virksomheden og Betaling - uden noget, der skal foldes ud, og Tours har fået sit eget afsnit med Tours og Personer i scans. Indstillinger ligger nederst.\n\nUnder Virksomheden → Health (admin) kan I se, om alt kører: databasen, hjemmesiden, tourene på Cloudflare, MPSkins, den natlige backup, Gmail og kalender, Dinero, DocuSeal, Betalingsservice, Matterport og nextviewAI - grøn, gul eller rød, med hvad der er galt. Øverst står, hvor mange der kigger på jeres tours lige nu, og hvor mange der har besøgt dem det sidste døgn, 7 og 30 dage - samlet og for hver tour. Siden opdaterer sig selv hvert 30. sekund.",
    screenshotUrl: "/news/health.png",
  },
  {
    minutesAgo: 0,
    title: "SEO og AI-synlighed: analysér en hjemmeside - og gå i dybden med \"Udvidet\"",
    body: "Under Kunder → SEO og AI skriver I adressen på en hjemmeside, og Arpo analyserer den: point for SEO, AI-synlighed, teknik og indhold, om ChatGPT, Claude, Gemini og de andre AI-tjenester må læse siden, og fund med det vigtigste først. nextviewAI søger, som kunderne ville gøre, og ser, om firmaet dukker op. Skriv gerne, hvad I vil vide (fx om vi kan gøre en forskel for en webshop), så svarer analysen på det, og I får en intern vurdering, som kunden ikke ser. Rapporten kan hentes som PDF, kobles til en kunde og vises i kundeportalen.\n\nNyt: \"Lav udvidet analyse\" går i dybden med hvert punkt. Den læser op til 40 sider og konkurrenternes forsider og giver trin for trin til hvert fund med færdige tekster og kode at kopiere, nye titler og beskrivelser side for side, indhold der bør skrives, flere søgninger, hvordan konkurrenterne står, og brugeroplevelsen ud fra skærmbilleder af siden. Den tager 3-5 minutter, og I kan godt gå fra siden imens. Den udvidede analyse kommer også med i PDF'en.\n\nSikkerhed: kun teamet kan starte analyserne, der kører højst 2 udvidede ad gangen og 6 i timen, og der læses kun offentlige sider. Den interne vurdering kommer aldrig med til kunden.",
    screenshotUrl: "/news/seo-og-ai.png",
  },
  {
    minutesAgo: 0,
    title: "Henvendelser fra hjemmesiden: i Leadindbakken, i klokken og givet til en sælger",
    body: "Når nogen skriver via kontaktformularen på nextview360.dk, bliver det et lead i Leadindbakken under den nye fane \"Fra hjemmesiden\" - med det, de har skrevet, hvad de er interesseret i, og hvilken side de skrev fra. Lasse og Victor får besked i klokken og en mail med det samme.\n\nEn admin giver leadet til en sælger med \"Giv til sælger\" lige på listen. Sælgeren får besked i klokken og kan ringe med det samme - de har selv skrevet til os. Fanen viser, hvor mange der venter på en sælger.\n\nSkriver en, der allerede findes i Arpo, kommer beskeden på deres deal som en note i stedet for et nyt lead, og den, der har dealen, får besked. Et lead, der var markeret som tabt, åbner igen.",
    screenshotUrl: "/news/hjemmeside-leads.png",
  },
  {
    minutesAgo: 0,
    title: "Kundens hjemmeside-tal i /kunde: nyt overblik med periode og sammenligning",
    body: "Under Statistik i /kunde ser kunder med en hjemmeside på vores motor nu et nyt overblik med to faner: Hjemmeside og Google-søgning. Øverst vælger kunden periode, og \"Sammenligning\" viser ændringen mod perioden lige før - på tallene og som en stiplet linje i grafen.\n\nHjemmeside viser besøg, sidevisninger, handlinger og henvendelser, en graf over besøg dag for dag, hvor de besøgende kommer fra (Google, direkte, sociale medier, AI-assistenter, andre hjemmesider, e-mail og annoncer), om de er på mobil, computer eller tablet, hvilke lande de er i, hvilke hjemmesider der sender besøg, de mest besøgte sider, hvad de besøgende bruger (knapper, telefonnummer, e-mail, formularer) og handlinger pr. side. Google-søgning henter Googles egne tal for perioden fra Search Console, når vi har adgang: klik, visninger, søgeord i top 3 og top 10, klik og visninger over tid, de mest brugte søgeord og hvor mange søgeord der ligger i top 3, 4-10, 11-20 og 21+. Under dem står kundens søgeord i websøgning, hvor tit de nævnes i AI-svar, og hvad vi har ændret på siden og hvad det gav.\n\nDet hele tælles uden cookies og uden banner, så tallene gælder alle besøgende: vi gemmer kun optællinger pr. dag, aldrig noget, der kan kende en besøgende igen. Kilder, enheder og lande tælles fra i dag. Kunden ser kun sine egne hjemmesider, og kun en rolle med adgang til statistik.",
    screenshotUrl: "/news/kunde-dashboard.png",
  },
  {
    minutesAgo: 0,
    title: "Månedsrapport til kunderne: nextviewAI skriver, vi læser og godkender",
    body: "Hver hjemmeside på vores motor har nu en Månedsrapport under Efter lancering i Website-builderen. D. 4. i hver måned skriver nextviewAI rapporten for måneden før ud fra tallene: besøg, handlinger og henvendelser, klik og visninger fra Google, placeringerne på google.dk, de ændringer vi har lagt ud, og de forslag fra SEO-agenten vi har gennemført. Teksten er i almindeligt dansk og har fire dele: Hvad skete der, Hvad gjorde vi, Hvad gav det og Næste måned. Alt sammenlignes med kalendermåneden før.\n\nRapporten starter som en kladde. Vi læser den, retter teksten og trykker \"Godkend og vis for kunden\". Først da ser kunden den i /kunde under Statistik, med den nyeste rapport foldet ud og de ældre under. En godkendelse kan trækkes tilbage, og \"Skriv rapporten\" laver en rapport for en tidligere måned. Klokken siger til, når der er nye rapporter at læse. Der går ingen mail til kunden endnu.",
    screenshotUrl: "/news/maanedsrapport.png",
  },
  {
    minutesAgo: 0,
    title: "Vagten de første 30 dage efter flytningen, og før-og-efter-rapporten",
    body: "Under Flytning og lancering i Website-builderen holder Arpo nu øje med en hjemmeside de første 30 dage efter, at domænet er flyttet til den nye side. Vagten starter, når der er sat flueben ved \"Domænet peger på den nye side\".\n\nFør flytningen trykker vi \"Mål startpunktet nu\". Så måles søgeordene fra strategien på google.dk hver nat, først for den gamle side og bagefter for den nye. Falder et søgeord mere, end det plejer, to dage i træk, ringer klokken. Et søgeord, der altid svinger, skal falde mere, før vi får besked. Klokken ringer også, når besøgende flere gange rammer en gammel adresse, der ikke findes. 404-vagten foreslår selv, hvilken ny side adressen skal sendes til, ud fra ordene i adressen.\n\nEn måned efter flytningen skriver nextviewAI før-og-efter-rapporten: Google de 28 dage før mod de 28 dage efter, placeringerne, omdirigeringerne og de adresser, der stadig mangler. Vi læser den, retter og godkender, og først da ser kunden den i /kunde under Statistik.",
    screenshotUrl: "/news/lanceringsvagt.png",
  },
  {
    minutesAgo: 0,
    title: "Mobiltjek før hver udgivelse af en hjemmeside",
    body: "Når en hjemmeside udgives fra Website-builderen, åbner Arpo nu først hver side i en rigtig browser, som en telefon på 390 px. Forsiden og menuens sider tjekkes også på en lille telefon og på en computer. Det er præcis de filer, der skal ud, der bliver tjekket.\n\nRødt stopper udgivelsen: en side, der er bredere end skærmen, et script, der fejler, et billede, der ikke vises, eller brødtekst under 15 px. Gult er knapper, der er for små til tommelfingeren. Det stopper ikke udgivelsen, men står på listen.\n\nResultatet står under Udgivelse med fundene side for side og billeder af siderne. \"Tjek på mobil nu\" kører tjekket på det, man arbejder på, uden at udgive. Skal en side ud trods rødt, kan en admin vælge \"Udgiv alligevel\", og så gemmes navnet ved tjekket.",
    screenshotUrl: "/news/mobiltjek.png",
  },
  {
    minutesAgo: 0,
    title: "nextview360.dk i Website-builderen, nu som den side vi har i dag",
    body: "Vores egen hjemmeside i Website-builderen er nu en tro kopi af den side, der ligger på nextview360.dk i dag. Det gælder alle 40 sider: forsiden, Løsninger, branchesiderne, byerne, cases, Om os, Kontakt og sitemap. Designet er det samme, også de svævende kort i toppen, filmen, kundebåndet med logoerne, brancheværktøjet og \"Find din branche\". De nye sider Hjemmeside og SEO er med under Løsninger i samme design.\n\nSiden er ikke låst fast. Hver sektion er en blok, som kan rettes under Indhold: tekster, billeder, knapper, punkter og priser. Menuen og bunden af siden rettes samme sted som på kundernes sider.\n\nSiden har det samme mobiltjek og særpræg-tjek som alle andre sider på motoren. Én sætning er fjernet, fordi særpræg-tjekket markerede den som en floskel.",
    screenshotUrl: "/news/nextview360-1-1.png",
  },
  {
    minutesAgo: 0,
    title: "Kundens gennemsyn: kunden går hjemmesiden igennem før lanceringen",
    body: "Website-builderen har et nyt trin, Kundens gennemsyn, før Udgivelse. Vi sender en gemt version til kunden, og de går den igennem side for side på mobil og computer på /gennemsyn. Kunden finder den også på sin egen kundeside.\n\nDe kan pege og skrive: de klikker på det, der skal ændres, og skriver hvad. De kan rette tekster direkte på siden eller i en liste over alle sidens tekster. For hver ting kan de se, om den er modtaget, rettet, ikke ændret, eller om vi har et spørgsmål. Til sidst godkender de hver side og så hele hjemmesiden. Det låser op for lanceringsdagen under Flytning og lancering.\n\nI Arpo kommer alt samlet side for side med et billede af stedet, som kunden så det. En tekstrettelse sættes ind i kladden med ét tryk. Et større ønske sendes til nextviewAI på den blok, det handler om. Klokken siger til ved ny feedback, og når kunden godkender. Der går ingen mails ud endnu.",
    screenshotUrl: "/news/kundens-gennemsyn.png",
  },
  {
    minutesAgo: 0,
    title: "Henvendelser: beskeder fra hjemmesiden bliver til leads med status, noter og kilde",
    body: "Beskederne fra en kundes hjemmeside på motoren kan nu være et lille CRM. Det er et tilvalg, vi slår til for de kunder, der har købt det, under Tilvalg i Website-builderen. Kunden finder dem så under Henvendelser i /kunde, og vi ser de samme i Website-builderen under Henvendelser. Uden tilvalget ser kunden beskederne under Statistik som før.\n\nHver henvendelse får en status: Ny, Kontaktet, Tilbud sendt, Vundet eller Tabt. Kunden og vi kan skrive noter til den, så alle kan se, hvad der er aftalt og af hvem.\n\nVi kan også se, hvor henvendelsen kom fra: Google, en annonce med kampagne og søgeord, en anden hjemmeside eller touren, og hvilken side besøget begyndte på. Det tager vi kun fra adressen og siden før. Når besøget begyndte på en anden side end formularen, husker siden kun kilden, hvis den besøgende har sagt ja til måling.\n\nUnder Statistik viser kortet, hvor mange nye henvendelser der venter. Kun ejere og medarbejdere kan se dem, for de indeholder personoplysninger.",
    screenshotUrl: "/news/mini-crm.png",
  },
  {
    minutesAgo: 0,
    title: "Ønsk et besøg: familien foreslår dage, skolen bekræfter med ét klik",
    body: "Hjemmesider på motoren kan nu have blokken Ønsk et besøg. Det er et tilvalg til efterskoler, som vi slår til under Tilvalg i Website-builderen. Familien skriver, hvilke dage og tidspunkter der passer dem, hvilken linje og hvilket skoleår de er interesseret i, og hvem der skriver: en forælder, den unge selv, en UU-vejleder eller kommunen. Formularen spørger ikke om noget følsomt.\n\nØnsket lander under Henvendelser. Skolen vælger dag, tid og hvem der tager imod og trykker Bekræft og send. Så står henvendelsen som Besøg aftalt, og der kommer en note om aftalen. En ny tid kan gemmes på samme måde.\n\nFamilien får en bekræftelse, en påmindelse dagen før og en tak dagen efter med et link til den virtuelle tour. Mailene sendes kun, når vi har slået dem til for skolen. De kommer fra skolens egen adresse, når skolens domæne er godkendt, og indtil da fra besoeg@nextview360.dk i skolens navn. Svar går altid til skolen. Skolen retter selv teksterne og det praktiske, fx parkering og program, i /kunde under Mails.",
    screenshotUrl: "/news/oensk-et-besoeg.png",
  },
  {
    minutesAgo: 0,
    title: "Læs op: hjemmesiden kan læses højt for de besøgende",
    body: "Hjemmesider på motoren kan nu få knappen Læs op. Den står nederst til venstre, på mobilen lige over ring-knappen. Når man trykker på den, læses siden højt med den stemme, der er indbygget i telefonen eller computeren. Oplæsningen starter ved det, man kigger på, og den del, der bliver læst, er markeret. Man stopper den med samme knap.\n\nDen er lavet til de besøgende, der har svært ved lange tekster, fx de unge og forældrene på en specialefterskole. Teksten bliver ikke sendt nogen steder hen, og der bruges ingen cookies. Knappen vises kun i browsere, der kan læse op.\n\nDen slås til i Website-builderen under Struktur, Toppen og bunden, ved siden af ring-knappen.",
    screenshotUrl: "/news/laes-op.png",
  },
  {
    minutesAgo: 0,
    title: "Quiz: hvilken linje passer til dig?",
    body: "Hjemmesider på motoren kan nu have blokken Quiz. Den besøgende svarer på nogle få spørgsmål og får at vide, hvad der passer bedst, fx hvilken linje på en efterskole. Under det bedste svar står op til to andre, der også kan være værd at kigge på, og hvert resultat kan have sin egen knap, fx til linjens side eller til Ønsk et besøg.\n\nI Website-builderen skriver man spørgsmålene, svarene og resultaterne, og ved hvert svar vælger man, hvilke resultater det peger på. Svarene bliver på den besøgendes egen skærm. Intet bliver sendt eller gemt.",
    screenshotUrl: "/news/linje-quiz.png",
  },
  {
    minutesAgo: 0,
    title: "Hvad koster et år? Efterskolens pris med statens elevstøtte",
    body: "Hjemmesider på motoren kan nu have blokken Hvad koster det?. Familien skriver husstandens indkomst og hvor mange andre børn under 18 der bor hjemme. Så ser de statens støtte pr. uge, hvad de selv betaler pr. uge, og hvad hele året koster. Hele tabellen med satserne kan også foldes ud.\n\nSatserne er statens for skoleåret 2026/27 og ligger i motoren, så skolerne ikke selv skal holde dem ved lige. Vi lægger de nye ind hvert år. Skolen skriver kun sin pris pr. uge og antal uger. Indkomsten bliver på familiens egen skærm. Den bliver hverken sendt eller gemt.",
    screenshotUrl: "/news/elevstotte.png",
  },
  {
    minutesAgo: 0,
    title: "Materiale til fagfolk: PDF'er og en fast kontaktperson",
    body: "Hjemmesider på motoren kan nu have blokken Materiale til fagfolk. Den er til UU-vejledere, kommuner og andre fagfolk, der vejleder en ung og familien. De kan hente skolens PDF'er med ét klik, fx målgruppebeskrivelse, dagligdag og priser for kommuner, og de kan se, hvem på skolen de skal kontakte.\n\nI Website-builderen uploader man PDF'erne direkte i blokken, eller man vælger nogle, siden allerede har. De gemmes hos os og udgives sammen med siden. En PDF må fylde højst 4 MB, og PDF'er med script, formularer eller vedhæftede filer bliver afvist.",
    screenshotUrl: "/news/fagfolk.png",
  },
  {
    minutesAgo: 0,
    title: "Se hvad familierne kigger på i touren efter besøget",
    body: "Når skolen bruger tak-mailen efter et besøg, får hver familie nu sit eget link til den virtuelle rundvisning. Under Henvendelser kan skolen se, at familien har åbnet touren, hvor længe de var der, hvilke rum de kiggede mest i, og om de trykkede på kontakt eller book. På kortet står der fx \"Har set touren, 6 min\".\n\nSå ved skolen, hvad familien er mest interesseret i, før de ringer. Mailen henviser til skolens privatlivspolitik, der forklarer linket.",
    screenshotUrl: "/news/personligt-tour-link.png",
  },
  {
    minutesAgo: 0,
    title: "Privatlivspolitik på alle hjemmesider, skrevet ud fra det siden bruger",
    body: "Alle hjemmesider på motoren har nu en privatlivspolitik, som er linket fra bunden af siden. Den skriver sig selv ud fra det, siden faktisk bruger: formularerne, Ønsk et besøg, mails om besøget, det personlige tour-link, tællingen uden cookies, statistik- og annoncecookies, kort, video og touren. Derfor står der kun det, der er sandt for netop den side.\n\nSkolen kan selv skrive, hvor længe de gemmer henvendelser, og tilføje egne afsnit. Mangler virksomhedens e-mail eller adresse, er det et rødt punkt i særpræg-tjekket, for politikken skal kunne sige, hvem man skal skrive til.",
    screenshotUrl: "/news/privatlivspolitik.png",
  },
  {
    minutesAgo: 0,
    title: "Placeringer på mobil fra kundens by, med kort og Googles AI-svar",
    body: "Søgeordene på Google under SEO-overvågning bliver nu også målt hver morgen på en telefon, der søger fra kundens postnummer eller by. Ved hvert søgeord står der, hvor siden ligger på mobilens første side, om Google viser kortresultater, og om kunden er med i dem. Det står også, om Googles AI-svar bruger siden som kilde.\n\nDet er der, de fleste lokale kunder søger, og det kan se helt anderledes ud end på en computer. Grøn betyder, at kunden er med eller i top 3. Rød betyder, at kunden ikke er med.",
    screenshotUrl: "/news/placeringer-mobil.png",
  },
  {
    minutesAgo: 0,
    title: "Mål for kundens hjemmeside, og hvad vi arbejder på nu",
    body: "Under SEO-overvågning kan vi nu sætte op til 5 mål for en kundes hjemmeside. Et mål kan være en placering på Google for et søgeord, eller et antal henvendelser, handlinger eller besøg på 30 dage. Til hvert mål skriver vi en linje om, hvad vi gør nu for at nå det. Arpo viser selv, hvor langt målet er nået, og markerer det, når det er nået.\n\nKunden ser målene i /kunde under Statistik, i afsnittet \"Det arbejder vi på nu\". De kan se, hvor langt hvert mål er, og hvad vi gør. Samtidig viser placeringsgrafen i SEO-overvågningen en orange streg de dage, hvor en ændring blev udgivet. Så kan man se, om ændringen flyttede placeringen.",
    screenshotUrl: "/news/maal.png",
  },
  {
    minutesAgo: 0,
    title: "Kunden kan selv rette sin hjemmeside i /kunde",
    body: "Kunder med en hjemmeside på motoren har fået siden \"Ret hjemmesiden\" i /kunde. De kan rette kontaktoplysninger, overskrifter, tekster, knapper, åbningstider og spørgsmål, og de kan skifte billeder ud. De ser det hele side for side, som det står på den udgivne side. Når de sender rettelserne, kan de skrive en note med.\n\nI Arpo står rettelserne øverst på fanen Indhold under \"Rettelser fra kunden\", med før og efter. \"Læg i kladden\" sætter dem ind, og siden går først ud, når vi udgiver den som altid. Vi kan også svare kunden, fx hvis noget ikke er ændret. Ejere og medarbejdere hos kunden kan rette, og hvis man ser /kunde som kunden, kan man kun kigge.",
    screenshotUrl: "/news/ret-hjemmesiden.png",
  },
  {
    minutesAgo: 0,
    title: "Hent en kundes hjemmeside som ZIP",
    body: "Under Udgivelse i Website-builderen er der kommet \"Hent siden\". Du får den udgivne version som ZIP, med den færdige side præcis som den er udgivet, så den kan lægges på et hvilket som helst webhotel. Alt indhold og design følger med i én fil.\n\n\"Med Astro-projekt\" lægger motoren ved, sammen med sidens indhold og billeder. Så kan siden bygges igen andre steder med én kommando, som står i den medfølgende vejledning. Det er til kunder, der vil have deres side med, eller til en kopi hos os. Kun admins kan hente den.",
    screenshotUrl: "/news/hent-siden.png",
  },
  {
    minutesAgo: 0,
    title: "Klokken ringer, hvis en kundes hjemmeside er nede",
    body: "Arpo tjekker nu hver udgivet hjemmeside hvert 10. minut. Den tjekker Cloudflare-adressen, og kundens eget domæne, når det peger på siden. Svarer siden ikke to gange i træk, ringer klokken med det samme. Den ringer igen, når siden er oppe, og siger, hvor længe den var nede.\n\nUnder Udgivelse i Website-builderen står det under Oppetid: om siden er oppe lige nu, hvor hurtigt den svarer, hvor stor en del af tiden den har været oppe de sidste 30 dage, og hver gang den har været nede.",
    screenshotUrl: "/news/oppetid.png",
  },
  {
    minutesAgo: 0,
    title: "Kundens hjemmeside åbnes for Google, når domænet er flyttet, og ændringer meldes til IndexNow",
    body: "Indtil nu blev alle sider fra Website-builderen udgivet lukket for Google. Når der er sat flueben ved \"Domænet peger på den nye side\" under Flytning og lancering, åbner næste udgivelse siden for Google på kundens eget domæne. Cloudflare-adressen forbliver lukket, så siden ikke findes to steder. Under Udgivelse står det, om siden er åben, og om den skal udgives igen for at blive det.\n\nNår en åben side udgives, får Bing og de andre søgemaskiner, der bruger IndexNow, besked om de sider, der er ændret. Første gang er det alle sider. Google læser stadig sitemap.xml som før.",
    screenshotUrl: "/news/aaben-for-google.png",
  },
  {
    minutesAgo: 0,
    title: "Månedsrapporten kan hentes som PDF",
    body: "Når en månedsrapport er godkendt, kan kunden hente den som PDF i /kunde under Tal. Det er de samme tal og afsnit som på siden, med vores logo, klar til at sende videre eller printe. Før-og-efter-rapporten efter en flytning kan hentes på samme måde.\n\nI Website-builderen er der også kommet en \"Hent PDF\"-knap ved rapporten, så vi selv kan se den, som kunden får den.",
    screenshotUrl: "/news/rapport-pdf.png",
  },
  {
    minutesAgo: 0,
    title: "nextviewAI husker, hvordan hver kunde vil have det",
    body: "Under Strategi i Website-builderen er der kommet \"nextviewAI husker\". Skriv korte noter som \"De siger altid De\" eller \"Nævn aldrig priser\", så følger nextviewAI dem, hver gang den skriver for kunden: blokke, designbud, SEO-forslag og månedsrapporter. Sæt flueben ved \"Gælder alle sider\" for noget, der gælder alle vores kunder.\n\nNår du beder nextviewAI om at rette en blok og siger, hvordan kunden vil have det, spørger den \"Skal jeg huske det?\". Den husker kun, hvis du siger ja, og en note kan altid glemmes igen.",
    screenshotUrl: "/news/ai-hukommelse.png",
  },
  {
    minutesAgo: 0,
    title: "Søgeord fra Google i Strategi: Beskyt, Løft og Nyt",
    body: "Under Strategi i Website-builderen er der kommet \"Søgeord fra Google\". Skriv kundens nuværende domæne og tryk \"Find søgeord\". Arpo spørger Google via DataForSEO, Search Console når kunden har givet os adgang, og de tre nærmeste konkurrenter. Søgeordene deles i tre:\n\nBeskyt er det, siden allerede findes på i top 3 eller får klik fra. Det skal med på den nye side, på samme adresse eller med en omdirigering. Løft er det, siden findes på som nr. 4 til 30. Nyt er det, konkurrenterne findes på, og kunden slet ikke. \"+ Tilføj\" lægger et ord i strategiens søgeord. Det koster et par kroner hos DataForSEO, hver gang det hentes.",
    screenshotUrl: "/news/soegeord-plan.png",
  },
  {
    minutesAgo: 0,
    title: "To nye blokke i Website-builderen: Jobopslag og Booking",
    body: "Jobopslag viser ledige stillinger, som foldes ud med hele teksten og en knap til at søge. Med en opslagsdato kan Google Jobs vise stillingen. Efter ansøgningsfristen står den som lukket, uden søgeknap, og den tages ud af Google Jobs, næste gang siden udgives. Er der ingen stillinger, står der en kort tekst i stedet.\n\nBooking viser det, der kan bookes, med tid og pris, og en knap til kundens eget bookingsystem. Systemet åbner først, når den besøgende trykker, så det giver ingen cookies på siden. Under knappen står \"Eller ring\" med virksomhedens telefonnummer. Begge findes også som moduler under Strategi.",
    screenshotUrl: "/news/jobopslag-booking.png",
  },
  {
    minutesAgo: 0,
    title: "Samtykkelog: hvert ja og nej til cookies gemmes som bevis",
    body: "Har en kundes hjemmeside Google Analytics, Google Ads, Meta eller LinkedIn, gemmer Arpo nu hvert svar på cookiebanneret. Vi gemmer tidspunktet, de tjenester banneret spurgte om, versionen af siden og et tilfældigt id, som den besøgende har i sin browser. Der gemmes ingen IP-adresse og intet andet om personen.\n\nUnder Udgivelse i Website-builderen står det under Samtykkelog: hvor mange der har sagt ja og nej de sidste 30 dage, de seneste svar, og en søgning på et samtykke-id. Det er beviset, hvis en besøgende eller Datatilsynet spørger, hvad der er sagt ja til. Siderne får loggen med, næste gang de udgives.",
    screenshotUrl: "/news/samtykkelog.png",
  },
  {
    minutesAgo: 0,
    title: "SEO-analysen har fået en AI Search-del",
    body: "PDF'en fra SEO-analysen har nu en AI Search-del, som viser, om AI-tjenester kan finde, læse, stole på og citere kundens side. Øverst står en samlet score med søjler for hvert område, hvor mange tjek der er bestået, bør forbedres og er kritiske, og de tre vigtigste ting at gøre.\n\nBagefter kommer et kort for hvert tjek: AI-bots i robots.txt, sitemap, llms.txt, statuskoder, canonical og noindex, titler, tekst uden JavaScript, billeder, strukturerede data, interne links med et linkkort, afsender, citatgrænser, spørgsmål og lister, datoer, forfatter, svartid og delingsdata. Til sidst står det, vi kan måle, som andre ikke kan: hvor tit siden kom frem, da nextviewAI søgte som en kunde, og om siden svarer på de otte spørgsmål, kunderne stiller AI. Det er stadig én samlet PDF.",
    screenshotUrl: "/news/ai-search-rapport.png",
  },
  {
    minutesAgo: 0,
    title: "Importer et design lavet i Claude",
    body: "Har I lavet en side i Claude, kan den nu komme ind i Website-builderen. Under Design og Retninger og stil indsætter I HTML-filen eller koden fra Claude-artefaktet, eller vælger filen. nextviewAI laver en ny designretning ud fra designets farver, skrifter og hjørner, og laver afsnittene om til motorens egne blokke med designets tekster.\n\nI ser retningen og blokkene, før noget bliver brugt. Med ét klik tilføjer I retningen, og med et andet lægger I blokkene på forsiden. Begge dele kan fortrydes. Billeder og links til andre sider kommer ikke med, så kundens egne billeder kan komme på. Tal, priser, navne og citater, der kan være pladsholdere, står på en liste, så I kan tjekke dem med kunden. Anmeldelser bliver aldrig importeret, for de skal være rigtige kunders egne ord.",
    screenshotUrl: "/news/design-import.png",
  },
  {
    minutesAgo: 0,
    title: "Send en mail direkte fra ringelisten",
    body: "På hvert lead i ringelisten er der kommet en knap, \"Send mail\". Den åbner mailgeneratoren oven på listen, udfyldt med det, leadet allerede har: firma, kontaktperson, e-mail, hjemmeside og branche. Den seneste note fra opkaldet står under \"Hvad skal mailen sige?\". Er der kun ringet uden svar, står det der i stedet. Mailgeneratoren har fået en ny slags mail, \"Efter et opkald\": kort, med tak for snakken og et forslag om et møde. Den bruges, når man trykker \"Send mail\" på et lead, og kan også vælges på Generator-siden. Op til to tours fra samme branche, som allerede er ude, er valgt på forhånd.\n\nAlt kan rettes, før nextviewAI skriver, og forslaget kan rettes, før det sendes. Mailen går fra din egen Gmail, ligger på dealen og giver en opfølgningsopgave. På leadet står der bagefter \"Mail sendt\" med dato og navn. Lukker du vinduet, før mailen er sendt, er det, du har skrevet, der stadig, når du åbner det igen.",
    screenshotUrl: "/news/ringeliste-mail.png",
  },
  {
    minutesAgo: 0,
    title: "Hjemmesider på flere sprog",
    body: "En hjemmeside på motoren kan nu være på flere sprog. Under Sprog i Website-builderen slår I sprogene til: engelsk, tysk, svensk, norsk, fransk, spansk, italiensk, hollandsk, polsk og finsk. Hvert sprog bliver den samme side på sin egen adresse, fx /en/priser, med en sprogvælger i toppen. På mobilen ligger den i menuen. Google får at vide, hvilke sider der hører sammen, så den rigtige udgave bliver vist i hvert land.\n\nI kan oversætte hele siden, én side eller en enkelt tekst. Det kan gøres med nextviewAI, der kender virksomheden og skriver som en tekstforfatter i landet, også titler til Google og adresserne. Det kan også gøres med DeepL, et oversættelsesprogram, når det er sat op. Hver tekst står ved siden af den danske og kan rettes, og forhåndsvisningen viser sproget med det samme. En tekst uden oversættelse vises på dansk. Privatlivspolitikken bliver på dansk.",
    screenshotUrl: "/news/flere-sprog.png",
  },
  {
    minutesAgo: 0,
    title: "nextview360.dk viser rigtige tours",
    body: "Forsiden på nextview360.dk viser nu rigtige billeder fra vores kunders tours i stedet for tegninger. Under Brancher ser man fx Skyums velkomst, Halvorsmindes kort fra luften, Tolnes \"Sådan ser en dag ud\", Nibes pladskort, Boxdepotets ledige rum og Find vej og Fitness Uniteds holdsal. Under \"Sådan virker det\" ses det, touren henter, hvor den fører hen, og hvad kundeportalen måler. Kundeportalen er vist med en testtour.\n\nTouren lover ikke længere, at den ligger på Google. Der står i stedet hjemmeside og sociale medier.\n\nI tour-motoren er der også en rettelse: ledige pladser, datoer og hold virker nu også, når kunden ser touren på sit gennemsynslink, før den er udgivet.",
    screenshotUrl: "/news/nextview360-rigtige-tours.png",
  },
  {
    minutesAgo: 0,
    title: "Annoncer kan sende direkte ind i touren, til en quiz eller til en prisberegner",
    body: "Under Annoncer i Website-builderen kan en kampagne nu sende folk direkte ind i kundens 360°-tour i stedet for til en side. Vælg touren under \"Hvor annoncen sender hen\", så får kampagnen et link, der går lige ind i touren. Touren tæller besøgene under kampagnen, og kampagnekortet viser, hvor mange der kom ind i touren fra annoncen, og hvor mange af dem der trykkede på book eller kontakt. Når de trykker på kundens egne knapper i touren, følger kampagnen med videre, så en henvendelse på kundens side tæller for annoncen og ikke bare for touren. Det huskes kun på siden, uden cookies.\n\nNår nextviewAI bygger en landingsside til en kampagne, kan I også vælge \"Med quiz\" eller, for efterskoler, \"Med prisberegner\". Quizzen hjælper den besøgende med at finde det, der passer til dem, fx en linje eller en pakke, og formularen kommer lige efter. Resultatet står i formularen og sendes med henvendelsen, så kunden ved, hvad de skal tale om. Svarene sendes aldrig. Prisberegneren viser, hvad et år koster efter statens elevstøtte, og indkomsten bliver i browseren.\n\nnextviewAI's annonceplan kender nu kundens udgivne tours og kan selv foreslå at sende en kampagne ind i touren, hvor stedet er det, der sælger.",
    screenshotUrl: "/news/annoncer-landingssider.png",
  },
  {
    minutesAgo: 0,
    title: "Landingssiden siger det samme som søgningen, og annoncer kan åbne hjælperen",
    body: "En landingsside kan nu have en overskrift pr. søgeord. Kommer man fra en Google-annonce, og søgeordet fx indeholder \"pris\", viser siden overskriften om prisen i stedet for den almindelige. Så siger annoncen og siden det samme, uden at vi skal lave en side pr. søgeord. Google og alle andre ser den almindelige overskrift. Det sættes under Indhold på åbningen (\"Overskrift pr. søgeord\"), og nextviewAI skriver dem selv, når den bygger en landingsside til en Google-kampagne. Kampagnens link sender søgeordet med, så henvendelserne også viser, hvilket søgeord de kom fra.\n\nPå sider med hjælperen kan en kampagne også åbne den, når folk kommer (\"Åbn hjælperen, når de kommer\"). Det er til dem, der hellere vil spørge end udfylde en formular. Den besøgende skriver selv det første spørgsmål.\n\nAnnonce-drejebogen har også fået Googles AI Max: hvornår det skal bruges, og hvad der skal slås fra, når kampagnen har sin egen landingsside eller sender ind i touren.",
    screenshotUrl: "/news/overskrift-pr-soegeord.png",
  },
];

/**
 * Creates any of the three default posts that don't exist yet, and backfills
 * a screenshot onto one that was already created without one (e.g. the
 * first run of this function, before the screenshots existed) - same
 * can't-reach-production-DB workaround as ensureDefaultNewsPosts itself, so
 * a later screenshot addition still reaches prod without direct DB access.
 */
export async function ensureDefaultNewsPosts(adminUserId: string): Promise<void> {
  const user = await requireUser();
  if (user.role !== "ADMIN" || user.id !== adminUserId) return;
  // Replaced by "Møder booket denne uge - på forsiden" shortly after it went out.
  await prisma.newsPost.deleteMany({ where: { title: "Møder booket i dag - på forsiden" } });
  // First version pointed at a separate "Link til produkt" field, since replaced by the Ydelser links.
  await prisma.newsPost.deleteMany({
    where: { title: "Velkomstmail når kunden sættes Live", body: { contains: "Link til produkt" } },
  });

  // The map of where visitors came from was taken out again (a phone's network address seldom says where it is).
  await prisma.newsPost.deleteMany({ where: { title: "Danmarkskort i statistikken: se hvor i landet de besøgende kommer fra" } });

  // "Send eksempel" moved from the deal and the call list to its own page under Salg.
  {
    const moved = DEFAULT_POSTS.find((p) => p.title.startsWith("Send et eksempel på SMS"));
    if (moved) await prisma.newsPost.updateMany({ where: { title: moved.title, body: { not: moved.body } }, data: { body: moved.body } });
  }

  for (const post of DEFAULT_POSTS) {
    const existing = await prisma.newsPost.findFirst({ where: { title: post.title } });
    if (!existing) {
      await prisma.newsPost.create({
        data: {
          title: post.title,
          body: post.body,
          screenshotUrl: post.screenshotUrl,
          createdById: adminUserId,
          createdAt: new Date(Date.now() - post.minutesAgo * 60_000),
        },
      });
    } else if (!existing.screenshotUrl) {
      await prisma.newsPost.update({ where: { id: existing.id }, data: { screenshotUrl: post.screenshotUrl } });
    }
  }
}
