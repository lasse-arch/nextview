# Nextview360 tour-drejebog

Sådan laver vi en god tour. Denne fil læses af Claude i tour-editoren i Arpo
(og af Claude Code, når vi bygger videre på tour-motoren) - ret den her, så
lærer begge det nye.

## Det vigtigste

1. **Mobilen først.** De fleste besøgende er på telefon. Korte tekster, store
   knapper, intet der dækker hele skærmen længe.
2. **Aldrig forvirrende.** Få valg ad gangen. Én tydelig vej videre. Hellere
   fjerne en funktion end at tilføje en, der skal forklares.
3. **Touren skal konvertere.** Den slutter altid ved en handling: book bord,
   bliv elev, book en rundvisning, lej en boks, bliv medlem. Handlingen er
   altid synlig (CTA) og kommer igen, når folk har set nok ("Din plads venter").
4. **Rød tråd fra hjemmesiden.** Touren ligner kundens hjemmeside: samme
   farver, skrift, logo, tone og de samme handlinger (samme booking-link).
   Den besøgende skal føle, at de stadig er hos kunden - ikke hos os.
5. **Kunden er afsender.** Skriv i kundens stemme, til målgruppen (du/din).
   Nextview360 nævnes kun som "Præsenteret af nextview360" i menuen.
6. **Skriv som et menneske.** Ingen pyntetegn mellem ord: ingen midterprik
   (·), ingen lange tankestreger (— eller –) og ingen lodrette streger (|) som
   skilletegn. Brug komma, punktum, kolon eller en almindelig bindestreg -
   "Bramming, siden 1897", ikke "Bramming · siden 1897".
7. **Brug det, der findes.** Ligner et ønske en funktion, touren allerede har
   (stedkort, "Din plads venter", Vis mig rundt, historier, live data, tags …),
   så brug den - lav ikke en ny, der gør næsten det samme, og efterlign den
   ikke med CSS. Mangler en funktion, så sig det, så den kan bygges ind i
   motoren til alle tours.
8. **Sandt indhold.** Opfind aldrig priser, antal, åbningstider, navne eller
   tilbud. Brug kun det, kunden eller hjemmesiden siger. Mangler noget, så
   spørg eller lad det være ude.

## Start: hvordan touren åbner

- **Direkte i touren + invitation**: starter touren direkte (fx fordi kundens
  hjemmeside allerede har fortalt historien), så slå "Invitation til
  rundvisning" til (invite) med en person fra Personer (fx centerlederen). Et
  ansigt, der spørger "Skal jeg vise dig rundt?", får langt flere til at tage
  rundvisningen end en knap i menuen.

Ikke alle tours skal starte med et valg. Vælg ud fra, hvor folk kommer fra:

- **Direkte i touren** - når folk kommer fra en knap på hjemmesiden, der allerede
  har fortalt historien (fx "Se rummet" ved en bestemt boks). Hurtigst.
- **Forside** (cover) - stort foto af stedet, kort velkomst, én knap ind
  ("Træd indenfor") og stederne at vælge imellem. Premium; godt til
  restauranter, showrooms, hoteller. Fortsætter hjemmesidens fortælling.
- **Velkomst med fliser** - 3-5 fliser til det, folk kommer for. Godt når der
  er få, tydelige valg (efterskole: "Se et værelse", "Find dit værksted").
  Marker højst én flise som "Anbefalet".
  Portrætter (en lærer, forstanderen, en træner) giver touren et ansigt: sæt dem
  på fliserne med "Tonet i flisens farve" (tint) på en mørk eller accent-flise,
  så fotoet tones i flisens farve og teksten kan læses - også på lyse fotos.
- **Kort film** (intro) - fx en drone, der flyver ned til indgangen, før touren.
  Kun når der findes god video; max ca. 8 sekunder.
- **Luftfoto / tegnet kort** - til store områder (campingplads, skole med mange
  huse): folk vælger på kortet, hvor de vil ind.

"Vis mig rundt" er et godt førstevalg for folk, der ikke ved, hvad de leder efter.

- **Forside med film**: har vi en dronefilm, så lad den køre i baggrunden af
  forsiden i stedet for at spille den først - gæsten kan trykke med det samme,
  og touren henter imens. Kort og let (10-20 sek., 720p, 2-4 MB), en stående
  version til mobil, og et stillbillede fra filmen som foto.
- **Pladskort på 360° luftfoto**: kortet kan ligge direkte på jorden i 360°-luftfotoet (hjørnerne
  lægges på billedet set lige nedad) - eller lav et fladt luftfoto ud af 360°-fotoet
  og start dér. Dronen skal have hængt højt nok til at se hele pladsen.
- **180°-billeder**: marker billedet som 180° (ved billedet: "Billedet dækker") - så vises det
  til at kigge rundt i, så langt billedet går, overalt hvor det bruges.
- **Fliser over film** (Start → Bag fliserne): vil vi have fliserne, men også
  filmen, så læg dem over filmen i stedet for touren - små fliser ved 2-3
  valg, mellem/store ved 5+, og læg dem, hvor de ikke dækker det vigtigste i
  filmen (computer og mobil vælges hver for sig: mobilen viser et andet udsnit).

## Menu

- Fast mønster: **Velkommen til [Kunde]** → evt. **[Kunde] fra luften** →
  **2-5 grupper** i den besøgendes rækkefølge (først oplevelsen, så det
  praktiske, så "dit sted") → **handlingen** (Book bord, Ledige pladser …).
- Gruppenavne taler til målgruppen: "Din hverdag", "Dit hjem på …", "Til dit selskab".
- Max ca. 7 steder pr. gruppe. Udelad grupper uden rum.
- Sidemenu er standard. **Bar i bunden** (dock) til restauranter/showrooms med
  få, faste ting. **Rumvælger** (picker) til ens rum i størrelser (lager, hotel).

## Rundvisning ("Vis mig rundt")

4-7 stop, der fortæller en historie og slutter der, hvor man skal handle.
1-2 korte sætninger pr. stop. 6-10 sekunder pr. stop.
Personer: et stop viser af sig selv personerne fra stedkortet samme sted (fx
danselæreren i dansesalen). Et stop kan få sine egne (`people`) eller ingen
(`people: []`). Brug det, hvor et ansigt sælger stedet - lærere, kokken.

Med stemme (en lydfil pr. stop, `audio`): godt til skoler og steder, hvor en
rolig fortæller sælger stemningen (fx Tolne Efterskole). Slå "Man trykker selv
videre" til (`manual`), så gæsten styrer tempoet; ellers kommer næste stop, når
stemmen er færdig. Et sidste stop uden sted (tom `href`) er et afslutningskort.
Skal kortet sige det kortere end stemmen (fx korte, konkrete sætninger til en
specialskole), så skriv det i stoppets `short` - `text` er det, stemmen siger, og
rettes den, holder stemmen op med at spille.
Gæsten kan altid slå lyden fra. Lydfiler hostes hos os som alle andre filer.

Flere rundvisninger (`guides`): hver med sit navn og sine stop, fx én for hele
skolen og én pr. linjefag ("Padel", "Ridning"). Menuen får en knap til hver,
og en velkomstflise ({ guide: "<id>" }) eller et link "#rundvisning:<id>"
starter én bestemt. Godt, når gæsterne kommer for noget forskelligt.

Et stop kan også være et billede (`href: "#billede:<adresse>"`), fx et
dronefoto, der allerede ligger i menuen: det vises i fuld skærm (et 2:1-billede
som 360°) og hentes i baggrunden, før gæsten når dertil - godt som første stop
("Her ligger vi") eller til at vise hele området.

## Specialskoler og gæster, der gerne vil vide, hvad der kommer

Fx specialefterskoler (ADHD, autisme, nedsat kognitivt funktionsniveau):
- **Designet "Helt enkel"** (`design: { welcome: "simple", menu: "simple" }`):
  2-3 store knapper under hinanden, og en menu, der er én liste af store knapper.
  Ingen fliser, ingen undermenuer, ingen paneler ovenpå hinanden.
- **Intet dukker op af sig selv**: ingen "Din plads venter", ingen stedkort, ingen timere.
  Skriv i velkomsten, at der ikke sker noget, før man selv trykker.
- **Rolige skift**: `jump: "fade"` i stedet for at flyve gennem bygningen.
- **Stemme-rundtur, man selv styrer** (`manual`), og guiden viser altid "Næste: …".
- **"Sådan ser en dag ud"** (`day`): skolens rigtige dagsrytme fra ugeskemaet,
  med "Se stedet" ved hvert tidspunkt. Mens man kigger, viser en bjælke, hvilken
  del af dagen det er, og hvad der kommer bagefter.
- **Korte, konkrete sætninger** - én ting pr. sætning.
- **Forældre og fagfolk** er dem, der handler: giv dem en flise og en menugruppe
  (book rundvisning, optagelse, særlig støtte).

## Skolestart: tryghed for barnet og forældrene

Fx en stor folkeskole med 0. klasse og børnehave, hvor det første møde kan være overvældende:
- **Barnets tur** (en ekstra rundvisning med `kids: true`): 4-6 stop i barnets øjenhøjde -
  hvor jakken hænger, klassen, toilettet, legepladsen, DUS. Et billedtegn pr. stop (`icon`),
  få ord, og den venter altid på Næste. Giv den gerne en varm, rolig stemme (`voice` på guiden).
  Skriv, som man taler til et barn på 5-6 år.
  Slå "Følg barnet" til (`follow: true`): Matterports grå cirkler bliver til små tegnede børn på
  gulvet, og barnet trykker på et af dem for at gå derhen.
  Giv børnene stedets trøje (`shirt`): skolens farve, en krave og et enkelt, fyldt mærke - kun med
  ejerens ja til mærket. Ord (fx skolens navn) kan ikke læses på en telefon, så brug et tegn.
- **Dagen med skolens egne piktogrammer** (`day.steps[].icon`): de samme billedkort, som
  hænger på tavlen i klassen, så barnet kender dem igen første dag. Kun skolens egne kort
  eller nogle, de må bruge.
- **Spørgsmål og svar** (`faq`): madpakke og frugt, DUS-tider, hvad barnet skal have med,
  hvordan forældre hører fra skolen (Aula). Grupper dem (fx Hverdagen, DUS, Før første
  skoledag), og læg den i menuen.
- **Privatliv**: ingen børns navne eller genkendelige ansigter uden forældrenes skriftlige
  samtykke; slør tavler med elevnavne i scanningerne; medarbejderes navne og billeder kun med
  hver enkeltes ja.

## Stedkort og "Din plads venter"

- **Tider i teksten** (åbningstider, bemanding, sauna): aldrig i én lang
  sætning. En kort sætning og så én linje pr. dag med kolon - "Mandag -
  torsdag: 8-12 og 14-19" - så viser touren dem som en lille tabel. Selve
  åbningstiderne hører til i kontaktboksen (Kontakt → Åbningstider).

- **Stedkort**: når man lander et vigtigt sted, kommer et lille kort med 1-3
  sætninger om stedet og evt. en knap (til et andet rum eller en side). Kun på
  de vigtigste steder - ikke overalt.
- **Afsnit i længere tekster**: en tekst på mere end 3 sætninger (stedkort,
  "Læs mere", stop i Vis mig rundt, punkter) skrives altid med afsnit - en tom
  linje mellem dem, 2-4 sætninger hver, delt hvor emnet skifter, og den
  første som en kort indledning. Aldrig én lang blok. Det gælder også
  oversættelser og tekster hentet fra kundens PDF'er. Har en tour allerede
  lange blokke, deler knappen "Del lange tekster i afsnit" under Stedkort dem
  uden at ændre et ord.
- **Personer på stedkortet**: vis de mennesker, man møder netop dér - fx
  køkkenpersonalet ved spisesalen eller linjens lærere i deres lokale. Højst 3,
  rigtige portrætter (ansigtet tydeligt), fornavn og evt. rolle. Det gør stedet
  trygt og personligt - især på skoler.
- **Video i "Mød os"**: har kunden en præsentationsvideo (fx centerlederen,
  der fortæller om stedet), så læg den på personen under Personer - den står i
  profilen i stedet for fotoet. Brug selve filen (MP4); et Facebook- eller
  Instagram-link kan ikke afspilles i touren. Kort er bedst (under ca. 1 minut).
- **Infobokse ("Læs om …")**: vil man forklare noget kort (Wave, saunaen, et
  medlemskab), så lav en infoboks (boxes) og giv knappen linket "#boks:<id>" -
  den åbner oven på touren, og gæsten bliver i touren. Brug den hellere end at
  sende gæsten ud på hjemmesiden for et par linjer.
- **"Din plads venter"**: et kort efter ca. 90 sekunder med kundens vigtigste
  handling. Ét kort, aldrig mens menuen er åben.

## Efterskoler med linjer: "En linje på <skolen>"

- Ikke et skema, men hvordan det er at gå på linjen: 4-6 øjeblikke uden
  klokkeslæt (På banen, Fysisk træning, Swingen på video, Ude at spille,
  Sammen med hele skolen). Linjens egne steder flettet sammen med skolens
  fælles - fælles øjeblikke skrives én gang.
- Hvert øjeblik har et sted i touren OG et foto af livet dér. Fotoet fylder
  skærmen og toner over i det samme sted (et scannet rum eller et punkt på
  dronebilledet) - det tomme rum og rummet fyldt med elever bliver ét. Tag
  fotoet fra samme sted som scanningen, så virker det bedst.
- Har øjeblikket intet sted (golfbanen, en tur), står fotoene stort med
  touren sløret bagved - sæt aldrig et udendørs øjeblik i et tilfældigt rum.
- Hver linje får sit bedste foto på valget, og rigtige lærerportrætter -
  det er menneskene og det konkrete, der får tiøren til at falde.
- Slut med "Linjen fylder 7 timer om ugen", årets ture, en invitation
  (besøgsaften) og "Lidt af det hele" til dem i tvivl. Åbnes med #linjedag.

## Højskoler og skoler med valgfag: "Byg dit skema"

- Har skolen fagblokke (hovedfag, sidefag, valgfag), så lad gæsten bygge sin
  uge (`schedule`, #skema): ét fag pr. blok, pr. periode, med de faste ting
  (morgensamling, frokost, højskoleaften). Brug skolens rigtige fag, tider og
  tekster fra deres skema-side.
- Et fag behøver ikke være scannet. Giv det det bedste, der findes: et sted i
  touren ("Se stedet"), et punkt på luftfotoet, ellers fotos eller en kort
  film fra skolens fagside eller Instagram - og kun tekst, hvis der intet er.
- Slut med "Book en rundvisning" eller "Tilmeld dig".

## Campingpladser: pladskort over luftfotoet

- Har pladsen et pladskort og et fladt dronefoto (taget lige oppefra), så læg
  pladskortet gennemsigtigt over luftfotoet (Luftfoto og kort → Pladskort over
  luftfotoet), og ret de fire hjørner ind efter bygninger og veje.
- Bruger de Next-Stay, så hent pladserne derfra: gæsten vælger datoer, og de
  ledige pladser lyser grønt med "Book". Grønt kun, når pladskortet er slået
  til - ellers er det rent luftfoto.

## Virtual staging og årshjul

- **Virtual staging**: læg indhold på en rigtig flade i rummet - en velkomst
  fra forstanderen som video på væggen i forhallen, skolens Instagram på et tv,
  et skilt på en tavle. Brug det på 1-3 steder, hvor en skærm eller væg alligevel
  trækker blikket - ikke overalt. Video kører uden lyd; giv den gerne en knap
  (fx "Følg os" eller #kontakt).
- **Årshjul** (#aarshjul): efterskolens år måned for måned - det, en ny elev
  glæder sig til. 6-10 begivenheder med rigtige billeder er nok; slut med en
  knap (Book et besøg). Kan åbnes fra menuen eller ligge på en flade.

## Links

- Steder i touren vælges ved at stå der i forhåndsvisningen ("Tilføj det sted,
  du ser") - så kommer den rigtige retning med.
- Booking/bestilling åbner gerne som **popup over touren**, så folk ikke
  forlader touren. Sider, der ikke kan vises i popup, åbner automatisk i ny fane.
- Kundens hjemmeside, Instagram, kort: **ny fane**.

## Design

- Farver fra hjemmesiden - præcis sidens egne (Arpo måler dem på den viste
  side: knapper, top, bund, overskrifter, flader og logoets egne farver):
  `main` = den mørke/dominerende farve, `accent` = knapfarven, som den er -
  også en lys knap (guld, gul): touren skriver selv mørk tekst på den -
  `accentDark` = en mørkere udgave af accent, `soft` = en lys baggrund.
  Opfind ikke nye farver, når siden eller logoet har dem.
- Hjemmesiden har kun sort/grå/hvid + én brandfarve (fx Nymarksminde: rød på
  sort)? Så brug IKKE sort/grå som `main` - touren bliver tung. Brandfarven
  bliver `accent` (knapperne), og `main` bliver logoets mørkeste farve - har
  logoet heller ingen, så en dyb farve, der passer til
  stedet og går med brandfarven: skovgrøn til dyrepark/bondegård/natur, dyb
  havblå til strand og vand, varm mørkebrun til mad. `soft` varm og lys
  (creme/hø/sand) frem for grå. Eksempel Nymarksminde: main #2e5233, accent
  #d42826, accentDark #a81f1d, soft #fbf6ea, skrift Nunito, overskrifter Fredoka.
- Skrift: hjemmesidens skrift, hvis den findes på Google Fonts - ellers en tæt
  på. Overskrifter må have deres egen skrift (fx en serif til restauranter).
- Mørkt logo → sæt "logoOnLight", så det står på lys baggrund.

## Brancher

- **Efterskole/højskole:** Årshjul, Din hverdag, Skoledagen, Dit hjem på
  [Skole]. Handling: "Ledige pladser"/"Book en rundvisning", CTA "Bliv elev".
  Velkomst med fliser, Vis mig rundt, stedkort i værelser og fællesrum.
- **Restaurant/café/bar:** Restauranten, Køkkenet, Til dit selskab,
  Praktisk. Handling "Book bord" (popup), evt. "Bestil takeaway". Forside med
  foto + bar i bunden. Varm, indbydende tone.
- **Fitness:** Træning, Hold, Faciliteter. CTA "Bliv medlem".
- **Hotel/konference:** Dit ophold, Spis og drik, Møder og events,
  Faciliteter. CTA "Book nu".
- **Butik/showroom:** Butikken, Service, Praktisk. CTA "Book fremvisning" /
  "Find os". Gerne kort film (drone) før touren.
- **Lager/udlejning (fx Boxdepotet):** Størrelser, Adgang og sikkerhed,
  Faciliteter. Rumvælger, skift direkte mellem rum, ledige rum live, "Find vej"
  til boksen. CTA "Lej en boks".
  Flere tours: rummene i én rum-tour (kun rummene, jump instant), og facilitets-tourene linker ind i den med "#tour:<rum-tour>?ss=N&rot=…" i menuen - den åbner inde i facilitets-touren under dens menu. Alle tours forbindes direkte til Matterport (modellens ID), og stederne udpeges i forhåndsvisningen - intet fra MPSkins. Rum-touren skal være udgivet.
- **Campingplads/stort område:** start på dronebilledet (eller tegnet kort),
  ikke i Matterport - scanningerne ligger langt fra hinanden. Menuen og
  punkterne flytter folk rundt: "Til hele familien" (badeland, legeplads,
  minigolf, strand), "Find jeres plads" (én punkt pr. pladstype - komfort,
  havkig, deluxe, standard, telt, autocamper - med foto og "Book din plads";
  man filmer aldrig hver plads), "Bo i hytte" og "Faciliteter" (der vi har
  scannet). Det, der er lukket eller ikke scannet endnu (pool om vinteren),
  vises med kundens egne sommerbilleder på punktet (`images`) og evt. en
  360° fra luften - aldrig som "lukket". Pladskortet i menuen (popup).
  Tysk og engelsk er næsten altid relevant. Se Hals Strand Camping.
- **Kirkegård/skovbegravelse:** rolig tone; kun "Kontakt os".
- **Ukendt:** oplevelse → praktisk → "dit sted" → handling.

## Kæder med flere afdelinger

- En kæde (fx Fitness United med 5-6 centre) laves med "Søsterafdeling": den
  første afdeling bygges færdig og flot, og de næste laves i "Ny tour" med den
  som forbillede og "Søsterafdeling - samme kæde" sat til. Logo, farver,
  design, knapper, menuens grupper, infobokse, holdplan og invitation er så
  ens på alle, og kun afdelingens eget skiftes: navn, adresse, åbningstider,
  sociale medier, live data-siden, steder og personer.
- Brug afdelingens egen side som hjemmeside (fx fitnessunited.dk/skanderborg),
  ikke kædens forside - og afdelingens explore-link, hvis den har en gammel
  tour, så stederne kommer med.

## Gamle explore-tours

- En gammel tour konverteres aldrig bare 1:1. Stederne (placeringerne bag
  menuen og start) genbruges, men resten gøres bedre: nextviewAI viser "nu →
  sådan vil jeg lave den" for hvert punkt, og brugeren fjerner fluebenet ved
  det, der skal blive som før.
- Typisk gammeldags: ingen velkomst, en lang menu uden grupper, ingen tekst i
  rummene, ingen tydelig knap til hovedhandlingen, engelske standardtekster.

## Konvertering og måling

Målet er at kunne sige til kunden: "Touren sendte X besøgende videre til
booking i denne måned". Derfor:

- **Én hovedhandling pr. tour**, og den er altid ét tryk væk (CTA-knappen, i
  menuen, på stedkort i de vigtigste rum og i "Din plads venter").
- **Booking i popup over touren**, så folk ikke mister touren, hvis de fortryder.
- **Handlingen der, hvor lysten opstår**: et stedkort i det smukkeste rum med
  "Book dette bord" / "Se ledige værelser" slår en knap i en menu.
- Arpo måler selv hver tour (besøg, hvad folk kigger på, klik på booking og
  kontakt) - se fanen Resultater. Links til kundens egne sider får
  utm_source=nextview360, så kunden også kan se bookingerne i sit eget system.
- Når tallene viser, at folk ikke når handlingen (fx mange besøg, få klik),
  så flyt handlingen tættere på: et stedkort, en flise på velkomsten, eller
  "Din plads venter" tidligere.
- **Forslag ud fra tallene** (øverst i Resultater): nextviewAI ser, hvilke steder
  der fører til booking, hvad folk vælger først, og hvor de stopper. Gør mere
  af det, der virker: ryk de steder frem, der sender folk videre, og sæt
  handlingen ind dér. Vent til der er mindst 20 besøg - før er tallene tilfældige.

## Sprog

- Turister, udenlandske forældre, firmakunder: slå de sprog til under Sprog, og
  lad nextviewAI oversætte det hele (også tourens faste ord). Læs de vigtigste
  tekster igennem - velkomst, knapper og menu.
- Navne på steder og virksomheden oversættes ikke, og knapper skal være lige så
  korte som på dansk.
- Speak er dansk: på andre sprog kører "Vis mig rundt" med tekst.
- På kundens engelske side: brug koden med ?sprog=en, så touren starter på engelsk.

## Live data

- **Fitness med Flexybox** (holdbooking på profile.flexybox.com/<kæde>/…): sæt
  Holdplan op under Live data (link, vælg centeret), læg "Holdplan" (#hold) i
  menuen og de næste hold på stedkortet i holdsalen. Det beviser "varieret
  holdplan" med rigtige hold i stedet for at sige det.

Har kunden en side med ledige pladser, rum eller boliger (campingpladser,
depotrum, værelser), så vis dem live i touren (Live data): "12 ledige
pladser" med en book-knap ved hver - og "Ledig" ved de rum i menuen, der er
ledige. Det er det stærkeste salgsargument, en tour kan have: man ser
pladsen og kan booke den med det samme.

## Kunderejsen

En kunde kan have flere tours til forskellige steder i kunderejsen (fx én til
hjemmesidens forside og én til en bestemt produktside). Hver tour har ét mål.

## Punkter på dronebilledet / kortet

- Et punkt kan have billeder (`images`, man bladrer med et tryk), en knap
  (`button`, fx booking) og en 360° (`pano`), også når der ikke er et rum at gå ind i.
- Menupunkter og velkomstfliser kan pege på et punkt med `#punkt:<id>` -
  så åbner punktets kort på dronebilledet. "Vis mig rundt" viser punkter
  uden rum på dronebilledet.
- Velkomstens fliser må gerne have et foto (`image`) - det føles som stedet selv.
- Har stedet et pladskort/situationsplan, så læg det ind som `sitePlan`, og giv
  hvert punkt dets område på kortet (`planBox`) - "Se på pladskortet" viser det
  zoomet ind. I menuen: `#plan`.
- "Vis mig rundt" bruger punktets egen 360° (`pano`), når den findes - det er
  langt bedre end at zoome rundt på ét stort dronebillede.

## Interaktivt kort

Et tegnet kort, en situationsplan eller et dronefoto, som touren starter på
(`map`), med punkter man trykker på og går ind fra. Godt til steder med mange
bygninger eller et stort område (skoler, campingpladser, ferieparker).
- Sæt punkterne i editoren under "Interaktivt kort": "Sæt menuens rum ind"
  placerer menuens rum ét klik ad gangen (navn, sted i touren og ikon kommer med).
- Få kategorier (3-6) med tydelige farver - de bliver til filtret over kortet.
- De vigtigste steder lidt større (`size`), resten normale.
- Kortet kan stå alene - det behøver ikke en drone-scene.

## Logoet på velkomsten

- Står til venstre over overskriften (teksten er venstrestillet - et logo i
  midten over den ser forkert ud), i en højde efter formen: et firkantet
  badge større, et langt ordmærke lavere. Har logoet sin egen baggrund, får
  det ingen boks af os omkring. Det måles og sættes af sig selv (nextviewAI,
  upload og "Sæt logoet pænt") - ret kun, hvis det ser forkert ud.

## Velkomstens fliser - flot og tiltrækkende

- Farverne fra kundens hjemmeside (rød tråd). Fliserne er "dark" (hovedfarven),
  "light" (hvid) eller "accent".
- Den flise, der fører til at handle (book, tilmeld, kontakt), står i accent -
  højst én. Har siden en anden stærk farve (fx en orange knap ved siden af den
  grønne), kan den være accent, så handlingen springer i øjnene.
- Én anbefalet flise (den bedste første oplevelse), gerne med et foto. Højst 2
  fliser med foto; ingen foto på accent-flisen.
- Resten skifter mellem dark og light, så naboer ikke har samme farve.
- Knappen "Sæt fliserne flot med nextviewAI" under Fliser gør det af sig selv.
- Flisen til "Vis mig rundt" (eller en anden rundvisning) kan vise rundvisningens
  egne stop: under flisen (Start → Fliser → flisen) er knappen "Tag billeder af
  rundvisningens stop" - forhåndsvisningen går selv til op til 6 af stoppene,
  tager et billede af hvert, og flisen toner over mellem dem. Beder brugeren om
  det i chatten, så sig, at de skal trykke på den knap (du kan ikke selv tage
  billeder i touren).

- Menuen på computer kan blive stående, når man vælger et sted (`menuStaysOpen.desktop`) - så står den som en sidebar ved siden af touren, og man kan klikke rundt fra sted til sted. Slå samtidig "Dæmp touren bag menuen" fra, så rummet kan ses. På mobil skal den lukke (dækker rummet).
