# Design-drejebog: hjemmesider, der ikke ligner AI

Hvordan vi laver hjemmesider på motoren, der ligner kunden og ikke "en AI-side".
Reglerne her er dem, Website-builderens særpræg-tjek kører
(`src/lib/sites/distinct.ts`, vist i Arpo under Website-builder → Drejebog).
Ændres en regel, ændres den dér - denne fil forklarer tankerne bag.
nextviewAI skal følge den, når den skriver eller designer en side.

## Hvorfor AI-sider ligner hinanden

AI-værktøjer vælger det mest sandsynlige: centreret overskrift på hvid baggrund,
tre kort med ikoner, en række runde tal, en mørk knap-sektion, Inter-skrift,
indigo/violet accent, stockfotos og tekst fuld af "skræddersyede løsninger".
Hver del er fin for sig - tilsammen er det siden, alle har set tusind gange.
Vi undgår det ikke ved at være kreative for kreativitetens skyld, men ved at
bygge på det, kun kunden har.

## Principperne

1. **Strategi før design.** Mål, målgruppe, den ene hovedhandling og det, der
   gør kunden særlig, udfyldes først (Strategi-trinnet). Uden dem er der intet
   at bygge en særegen side på.
2. **Byttetesten.** Kan en konkurrent sætte sit navn på forsiden, uden at andet
   skal ændres, er siden generisk. Forsiden skal have kundens sted, folk, tal,
   fakta og ord.
3. **Rigtige ting slår flotte ting.** Ét ægte billede af stedet slår ti
   stockfotos. Et dokumenterbart tal slår et løfte. Nextview kan filme og
   fotografere - brug det.
4. **Bevidste valg.** Mindst to designretninger, der er tydeligt forskellige.
   Accent fra kundens egne farver. Én ting i designet, der er modig.
5. **Skriv som kunden taler.** Korte, konkrete sætninger. Knapper siger, hvad
   der sker ("Book en fremvisning", ikke "Læs mere").
6. **Mennesket har sidste ord.** Maskinen finder floskler og mønstre; kun et
   menneske kan se, om siden er kundens. De menneskelige tjek krydses af før
   udgivelse.

## Rødt (stopper udgivelsen)

- AI-floskler (listen `RED_PHRASES`): "skræddersyede", "vi brænder for",
  "næste niveau", "sømløs", "holistisk", "i højsædet", "passion for" ...
- Pladsholdertekst og tomme overskrifter.
- En om-tekst, der bare er navnet eller under 40 tegn.
- Stockfotos (Unsplash, Pexels, Shutterstock, iStock, Getty, Adobe Stock,
  Freepik ...) og AI-genererede billeder.
- Startdesignet (neutralt gråt med Inter) stadig i brug.
- Ord fra kundens egen liste over fravalg.

## Gult (advarsler, vi tager stilling til)

Sprog: lange tankestreger (—), tomme vendinger ("velkommen til", "høj
kvalitet", "vi tilbyder"), generiske knapper, emojis i overskrifter,
"Hurtigt, nemt og sikkert"-overskrifter, en forside, der åbner med navnet
eller "Velkommen", en forside uden noget konkret.

Billeder: manglende beskrivelser (alt), ingen egne billeder.

Design: Inter til både overskrift og tekst, indigo/violet/"knap-blå" accent,
kundens farver ikke brugt, et uændret udgangspunkt, kun én retning.

Opbygning: samme blok to gange i træk, mere end ét ikon-gitter pr. side, den
klassiske AI-forside (hero, ikon-kort, tal, knap-sektion uden egne billeder),
en forside, der kun er tekst, "100%" og "24/7", tynde sider, ingen rytme i
baggrundene.

Virksomhed og strategi: ingen fakta til AI-svar, ingen telefon eller e-mail,
ingen hovedknap, strategien ikke udfyldt, hovedhandlingen findes ikke på
siden, det særlige står ikke på forsiden, søgeordene står ikke i titler og
overskrifter, de menneskelige tjek ikke gjort.

## Til nextviewAI

- Skriv aldrig noget, der ikke står i kundens materiale eller strategien.
  Ingen opdigtede tal, kunder eller citater.
- Brug kundens egne ord fra "Hvordan taler de?" og deres hjemmeside.
- Foreslå blokke ud fra strategiens moduler og hovedhandling - ikke en fast
  skabelon. Variér udgaver og baggrunde.
- Kør særpræg-tjekket på dit forslag, og ret de røde punkter, før du afleverer.
