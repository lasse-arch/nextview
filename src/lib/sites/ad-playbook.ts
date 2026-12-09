/*
 * Annonce-drejebogen: what we know about ads that perform, written for nextviewAI (lib/actions/site-ads.ts reads it
 * into its system prompt) and for the team. Gathered December 2026 from the platforms' own help pages where they
 * exist, and from practitioners where they don't - those are marked "erfaring", never stated as the platform's rule.
 * Numbers from vendors are left out unless the platform says the same. When we learn something from our own
 * campaigns (the numbers in Annoncer), it goes here or in nextviewAI's memory, so every plan gets it.
 *
 * Sources:
 * - Google: Best practices for generating high-quality leads (support.google.com/google-ads/answer/13489421),
 *   Performance Max for lead gen (answer/13775965), responsive search ads (answer/6167122, answer/9921843),
 *   advanced location options (answer/1722038), consent mode in the EEA (answer/13695607).
 * - Meta: Andromeda and creative diversification (Meta's own material via searchengineland.com), Reels safe zones,
 *   the learning phase (about 50 optimisation events a week per ad set; ppc.land on Meta's own analysis).
 * - LinkedIn: Thought Leader Ads, Document Ads and Lead Gen Forms (Hootsuite, Sprout Social, Zapier guides - erfaring).
 * - Landing pages: one goal and one action, message match (Unbounce, Clutch, HubSpot); speed and conversion
 *   (web.dev case studies Rakuten 24, Swappie, T-Mobile; Shopify's store analysis).
 * - Branches: Google's retail Performance Max guide (answer/11546049, /13776350), Google Business Profile for
 *   restaurants and hotels (business.google.com, the 2026 hotel playbook), Google's healthcare policy
 *   (adspolicy/answer/176031), Efterskolernes Dag (efterskolerne.dk, skoleforeningen.org).
 */

export const AD_PLAYBOOK = `ANNONCE-DREJEBOGEN (det vi ved virker - brug det i hver plan)

Overordnet
- Annoncen er kun halvdelen. Klikket skal lande på en side, der fortsætter præcis det løfte, annoncen gav (samme overskrift, samme billede, samme handling). Send aldrig betalt trafik til forsiden, når der kan laves en side til kampagnen.
- Optimér efter det, der bliver til kunder, ikke efter billige henvendelser. Henvendelser der blev til en aftale (status "Vundet") er det rigtige mål.
- Få kampagner med nok data slår mange små. Hver kampagne/annoncesæt skal have budget nok til at platformens maskine kan lære.
- Vurder ikke før der er data nok: tidligst efter 14 dage eller ca. 20-30 klik pr. annonce, og rør ikke en kampagne de første 7 dage, medmindre noget er gået i stykker.

Google Ads (søgning)
- Byg på søgninger med købsintention: det kunden laver + by/område + ord som "pris", "bestil", "book", "besøg", "tilbud".
- Indstillinger:
  - Kun Google-søgning: slå Displaynetværket fra i søgekampagner (erfaring: det giver billige, dårlige klik).
  - Lokation: en lokal virksomhed vælger "Tilstedeværelse: personer i eller jævnligt i området", så folk der kun "interesserer sig for" byen ikke betaler sig ind. Landsdækkende kunder kan beholde standarden.
  - Byd: start med "Maksimér konverteringer" (evt. med maks. pris pr. klik i starten). Skift til "Mål-CPA" når kampagnen har mindst 15 konverteringer på 30 dage (Googles egen grænse for at Smart Bidding kan arbejde). Vælg ÉT trin i tragten at byde efter.
  - Søgeord: kernen i eksakt match og sætningsmatch. Bredt match/AI Max kun sammen med Smart Bidding, konverteringsmåling og en god liste af ord der aldrig må vises for (fx gratis, job, praktik, brugt, gør-det-selv, konkurrenters navne hvis ikke ønsket).
  - Tidsplan: brug hele døgnet i starten, og skær først ud fra tal.
- Responsive søgeannoncer: mindst 2 annoncer pr. annoncegruppe med annoncestyrke "God" eller "Fremragende". 8-15 forskellige overskrifter (ikke samme budskab med andre ord), søgeordet i mindst 2 overskrifter, 4 beskrivelser. Fastgør (pin) kun når noget juridisk SKAL stå først. Hver annonce har sit eget link til landingssiden.
- Udvidelser (assets): opkald, sitelinks til de 4 vigtigste sider, infotekster (fakta fra strategien), strukturerede uddrag, billeder af stedet, lokation hvis Google Virksomhedsprofil findes.
- AI Max for søgekampagner (Googles AI-tilvalg til en søgekampagne: søgeordsfri matchning ud fra siden og annoncerne, tekster Google selv tilpasser, og at Google selv vælger landingsside): kun når konverteringsmålingen er sikker og kampagnen allerede giver henvendelser. Sæt det op sådan:
  - Udvidelse af landingssidens URL ("final URL expansion") SLÅS FRA, når kampagnen har sin egen landingsside, sender ind i touren eller har overskrift pr. søgeord. Ellers send kun til de rigtige sider med URL-medtagelser, og udeluk job, privatlivspolitik, kontakt til fagfolk og lignende.
  - Teksttilpasning: tjek de tekster Google laver, før de kører. Slå den fra, hvis kunden har ord, der ikke må stå (specialefterskoler, sundhed, jura, priser der skifter).
  - Brug brand-udelukkelser (konkurrenter, eller kundens eget navn i en kampagne til nye folk) og lokation som ved almindelige søgekampagner.
  - Se søgetermrapporten under "AI Max" hver uge de første 4 uger og læg dårlige ord i "aldrig vis for". Sammenlign med kampagnen før (Googles egne eksperimenter), ikke med en følelse.
- Overskrift pr. søgeord (Arpo): en Google-kampagnes link sender søgeordet med (utm_term={keyword}). En landingsside med "Overskrift pr. søgeord" viser den overskrift, der passer til søgningen, så annonce og side siger det samme (message match) uden en side pr. søgeord. Google og alle andre ser den almindelige.
- Performance Max kun når der er sikker konverteringsmåling og helst 30+ konverteringer om måneden; brug ellers søgekampagner.
- Måling: Google Ads-tagget og "udvidede konverteringer for leads" kræver samtykke (Consent Mode v2: ad_user_data og ad_personalization). Siden sender kun til Google efter ja.

Meta (Facebook og Instagram)
- Kreativet er målretningen nu: Metas system (Andromeda) matcher annoncen med folk ud fra selve annoncen. Brug bred målretning (alder og område), og læg kræfterne i 3-6 annoncer der er VIRKELIG forskellige: forskellige vinkler, budskaber, personer og formater - ikke den samme annonce i 5 farver.
- Indstillinger:
  - Mål: "Kundeemner" (leads) eller "Interaktion" til varme målgrupper. Advantage+ placeringer og Advantage+ målgruppe, med udelukkelser (fx eksisterende kunder) hvor det giver mening.
  - Læringsfasen: et annoncesæt skal have ca. 50 konverteringer på 7 dage for at komme ud af læring. Er budgettet for lille til det, så saml i færre annoncesæt eller optimer efter et trin højere oppe (fx klik på "Ønsk et besøg").
  - Budget på kampagneniveau (Advantage+ kampagnebudget), og lad være at ændre budgettet mere end ca. 20 % ad gangen.
- Format: lodret 9:16 til Reels og Stories (og 4:5 til feed). Hold tekst, logo og knap inden for sikkerhedszonen (fri top, bund og sider). Det vigtigste i de første 3 sekunder. Tekster brændt ind (mange ser uden lyd). Rigtige mennesker og rigtige steder slår stockfotos.
- Instant forms (leadformularer i Meta): flere men ofte lettere henvendelser. Brug "Højere intention" (et bekræftelsestrin) og 1-2 kvalificerende spørgsmål, eller send til landingssiden, når kvaliteten betyder mest. Følg op hurtigt.
- Retargeting kun via Meta Pixel efter samtykke, eller målgrupper uden noget på siden: har set 50 %+ af en video, har interageret med profilen, har åbnet formularen.
- Særlige kategorier: job, bolig, kredit og politik har begrænset målretning.

LinkedIn (B2B)
- Til erhvervskunder, hvor beslutningstageren kan rammes på stilling, branche og virksomhedsstørrelse. Dyrere pr. klik, men tættere på den rigtige køber.
- Thought Leader Ads (en medarbejders eget opslag promoveret) virker ofte bedre end firmaopslag (erfaring) - især til viden og holdninger, ikke produktreklame.
- Document Ads med noget der er værd at give væk (guide, tjekliste, case) og evt. Lead Gen Form foran. Leadformularer er udfyldt på forhånd fra profilen og giver flere henvendelser end en ekstern side (erfaring).
- Mål på kvalificerede møder, ikke på antal formularer.

Materialer (hvad der skal laves)
- Til hver kampagne: 3-6 forskellige kreativer med hver sin vinkel: (1) stedet/produktet set indefra, (2) et menneske der fortæller (kunde, ejer, elev), (3) det der adskiller dem sagt direkte, (4) bevis (tal, anmeldelse, kendt kunde - kun hvis det er rigtigt), (5) "se det selv": 360°-touren som skærmoptagelse, hvor man går rundt.
- Formater: video 9:16 6-15 sek (hook i første sekund), video 1:1/4:5 til feed, stillbilleder 1:1 og 4:5, karrusel med 3-5 kort (fx et rum pr. kort), Google: billeder 1,91:1 og 1:1 + logo.
- Nextview360 kan filme, fotografere og lave touren - foreslå det, når kunden mangler eget materiale.

Landingssiden (siden annoncen sender til)
- Ét mål og én handling (kundens hovedhandling). Knappen synlig uden at scrolle på mobil, og igen nederst.
- Overskriften gentager annoncens løfte med de samme ord (message match). Det giver også bedre Kvalitetsresultat hos Google.
- Rækkefølge der virker: problemet som overskrift + "Bliv ringet op" (navn og telefon) lige under + "Valgt af" med rigtige kunder fra branchen + stedet/touren i en telefon -> kundernes logoer lige under toppen (tryghed, før de skal skrive noget) -> tre trin: sådan foregår det, skrevet som handlinger (aldrig spørgsmål eller priser på siden - prisen tager samtalen) -> beviser fra det rigtige arbejde: en case fra branchen med billeder, produktet vist (skærmbilleder, fremvisning), gerne tal -> "Bliv ringet op" igen. Ingen menu, ingen spørgsmål og svar: siden har ét job.
- Beviserne er sidens egne færdige afsnit (byggesten), kopieret som de er, i sidens eget design. Vis det rigtige arbejde frem for at skrive påstande: logoer, cases og billeder af det leverede overbeviser mere end tekst.
- Kort formular: "Bliv ringet op" med kun navn og telefon, og "Eller ring selv til <en rigtig person>" med billede under. På mobil står "Ring selv op" og "Bliv ringet op" altid nederst.
- Hurtig på mobil: sider med LCP under ca. 2,5 sek. konverterer markant bedre end langsomme (web.dev-cases). Motoren er hurtig, så undgå tunge videoer øverst og store billeder uden grund.
- En kampagneside står uden for menuen og er lukket for Google, så den kan skrives præcist til annoncen uden at konkurrere med SEO-siderne.
- Andre landingssider end den almindelige (vælges i Annoncer):
  - Touren som landingsside: annoncen sender direkte ind i kundens 360°-tour. Stærkt hvor stedet sælger (efterskoler, hoteller, restauranter, lokaler, boliger) og til "se stedet"-annoncer og retargeting. Kræver en tydelig book/kontakt-knap i touren. Besøgene tælles under kampagnen, og kampagnen følger med kundens knapper videre.
  - Quiz ("Hvilken linje/pakke passer til dig?"): engagerer kolde målgrupper, der ikke er klar til at skrive endnu, og giver en bedre henvendelse, fordi resultatet sendes med. 3-5 lette spørgsmål, resultatet, så formularen. Aldrig følsomme spørgsmål.
  - Hjælperen (når kunden har tilvalget): kampagnens link åbner sidens hjælper, så de kan spørge i stedet for at udfylde en formular. Arpos svar på Metas "klik for at sende en besked", men på kundens egen side og uden Messenger. Godt til kolde målgrupper og spørgsmål om pris, optagelse og praktik.
  - Prisberegner (efterskoler: statens elevstøtte): fjerner den største tvivl, prisen, og passer til forældre i overvejelsesfasen. Indkomsten bliver i browseren.

Målet afgør kampagnen (kundens hovedhandling)
- Skrive/formular: kampagner optimeret efter henvendelser, målt med kampagnelinket i Arpo, og efter "Vundet", når annoncekontoen kan få det.
- Ringe: opkaldsudvidelser og opkaldsannoncer, telefonknappen øverst på mobil; tæl opkald fra annoncen i kontoen.
- Booke: send til bookingen (bookingsystemet måler selve bookingen); hos restauranter og hoteller også Google Virksomhedsprofilens bookingknap.
- Købe (webshop): salgskampagner med produktfeed; købet måles i webshoppen (fx Shopify), ikke i Arpo. Mål på omsætning i forhold til annoncekroner.
- Tilmelde sig: frist og pladser i budskabet, ekstra budget og retargeting de sidste uger før fristen.
- Komme forbi: lokation og vejvisning, åbningstider, arrangementer.

Brancherne (brug den eller dem, der passer til kunden)
- Efterskoler og skoler (flere elever): to målgrupper med hver sin tone: de unge (det sociale, linjerne, hverdagen, set med deres øjne) og forældrene (trygheden, det faglige, prisen og elevstøtten). Meta: unge under 18 kan kun rammes på alder og sted, så rammer man forældrene på interesser. Efterskolernes Dag (en årlig fællesdag i september) er årets største besøgsdag: kampagne i ugerne op til og retargeting bagefter. Kør også kampagner på åbent hus, ledige pladser til næste skoleår og venteliste. Rundvisning og film fra hverdagen er det stærkeste materiale. Specialefterskoler: nævn aldrig diagnoser om modtageren, og ram aldrig på helbred.
- Lokale håndværkere og serviceydelser: Google-søgning med by og "pris", "akut", "tilbud"; lokation som tilstedeværelse og radius; opkald som hovedhandling; Google Virksomhedsprofil med anmeldelser og billeder; Meta til før-og-efter af rigtige opgaver (med kundens lov).
- Restauranter, caféer, hoteller og oplevelser: Google Virksomhedsprofilen er det vigtigste (billeder, menu, åbningstider, bookingknap). Lokale søgeannoncer omkring stedet; Meta og Instagram til stemning, sæson og arrangementer med billeder og film fra stedet. Bookingen måles i bookingsystemet.
- Webshops: produktfeed (fx via Shopifys Google-kanal) og salgskampagner (Shopping/Performance Max) med enkel opbygning og ét samlet budget; lad nye kampagner køre ca. 6 uger før der dømmes. Mange forskellige billeder og formater. Meta: katalogannoncer og Advantage+ salgskampagner. Med få produkter: søgeannoncer på produktnavne og kategorier frem for Performance Max (erfaring).
- Erhverv og B2B (også Nextview360 selv): Google-søgning på problemet og løsningen, LinkedIn på stilling og branche, cases med rigtige kunder og kendte navne (med lov), et møde eller en demo som handling; lange beslutninger, så retargeting og måling på møder og vundne aftaler.
- Sundhed, klinikker og behandlinger: Google og Meta har skærpede regler (ingen receptpligtig medicin i annoncer, ingen målretning på helbred). Annoncer må ikke antyde noget om modtagerens helbred ("Har du ondt i ryggen?" er ikke tilladt hos Meta), ingen løfter om resultater, og danske regler for reklame for sundhedsydelser skal følges.
- Job og rekruttering: særlig annoncekategori med begrænset målretning (ikke alder og køn). Vis arbejdspladsen og kollegerne; ansøgning i få trin.
- Foreninger, events og tilmelding: frist og antal pladser, nedtælling, retargeting af dem der har set siden.`;
