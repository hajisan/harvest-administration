# Tekster og datoer i brugerfladen

Status: skrevet 2026-12-11 ud fra designsystemets styleguide. Reglerne gælder alle tekster i `apps/web`: knapper, overskrifter, beskeder, mærker og datoer. Ord fra domænet står i ordlisten i `CLAUDE.md`.

## Sprog og tone

- Brugerfladen er på dansk. Kode og klassenavne er på engelsk.
- Brug gårdens ord konsekvent: afgrøde, høstliste, beholder, kunde, vejning, pris pr. kg, månedsopgørelse. Skriv ikke «produkt», «ordre» eller «item».
- Sætninger starter med stort. Ingen udråbstegn, ingen emojis og ingen «venligst».
- Personer omtales ved rolle (chefgartneren, gartner, køkkenet) i eksempler og dokumentation.
- Eksempler og testdata bruger opfundne tal og navne, fx «Restaurant A». Gårdens rigtige priser, mængder og kundenavne kommer aldrig i repoet.

## Tal

- `1.250 g`, `12,40 kg`, `12,4 kg` (totaler i Overblik har én decimal som i KpiTile), `1.496,00 kr.`, `125 kr. pr. kg`: mellemrum før enheden, punktum som tusindtalsskilletegn og komma som decimaltegn (`Intl.NumberFormat('da-DK')`).
- Beholdere skrives med gangetegn: `3 × kasse`.
- En værdi, der mangler, skrives «–». Et felt eller en celle er aldrig tom.

## Tekstregler

1. **Knapper siger, hvad der sker.** Et udsagnsord og det, det handler om: «Gem pris», «Start vejning», «Tilføj til torsdag». Aldrig «OK», «Ja» eller «Fortsæt».
2. **Den sikre handling er den primære knap i en dialog.** Ved uvejede varer er «Vej færdigt» primær, og «Forlad Vejning» er sekundær.
3. **Overskrifter i dialoger beskriver situationen.** «3 høstede varer er ikke vejet», ikke «Vil du gå?».
4. **Samme ting har samme navn overalt.** Knappen og beskeden bruger samme ord: «Markér gratis» giver «Squash er markeret gratis».
5. **Kort, direkte dansk.** Ingen undskyldninger. En fejl siger, hvad der ikke skete, og hvad man gør nu.

### Beskeder

- Bekræftelser følger mønsteret «<ting> er <gjort>»: «2.350 g pastinak til Restaurant B er gemt», «Prisen for squash er gemt: 38 kr. pr. kg fra uge 49». Flere oplysninger står efter et komma. Mangler det gemte noget, står det som mærke under teksten: «Mangler pris» efter en vejning uden pris.
- Mens noget i Vejning gemmes, siger knappen «Gemmer …», og det indtastede kan ikke ændres, før der er svar.
- Krydset på en bekræftelse hedder «Luk besked» for skærmlæsere.
- Der vises ingen bekræftelse efter log ind. Siden, der åbner, viser, at det lykkedes.
- Fejl uden forbindelse: «Bestillingen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.» Et nyt forsøg uden forbindelse siger «Stadig ingen forbindelse.».
- En ny vejning gemmes altid på enheden først (US-OF-02). Uden forbindelse siger bekræftelsen «1.000 g spinat til Restaurant A er gemt, venter», og der vises ingen fejl. Øverst på siden står, hvem der vejer: «Offline. Du vejer som Test Gartner.»
- Når serveren ikke kunne gemme en vejning, står den under «Skal rettes» med grunden og det, man kan gøre: «Tallene blev afvist. Tjek vægt, beholder og antal.» Er det serveren, der fejler, hedder knappen «Send igen». Er linjen allerede vejet færdig, står der, hvad der er vejet i dag: «Vejet i dag: 1.200 g kl. 10.45.» Kan dagens vejninger ikke hentes: «Dagens vejninger kunne ikke hentes, så listen kan være gammel.»
- Skriv «enheden» om den iPad eller telefon, appen er åben på: «1 vejning er gemt på enheden og sendes, når du er logget ind.»
- Feltfejl siger, hvad der skal skrives: «Skriv prisen pr. stk.», «Den nye adgangskode skal have mindst 8 tegn.»
- Tomme sider siger, hvad der mangler, og hvad man kan gøre: «Ingen plan for uge 51 endnu». Skriv kun det, der er afklaret med gården.

### Udskrifter

- En udskrift på flere sider har sidens nummer uden antal: «Side 1», «Side 2». Antallet kendes ikke sikkert, fordi en side kan løbe over med store margener. Er der kun én side, står der intet nummer.
- Høstopgørelsen tæller siderne for hver uge og kunde. Under tabellen står «Fortsætter på næste side» på alle ugens sider undtagen den sidste, så man kan se, hvis en side mangler.

## Datoer og tegn

Alle datoer og uger skrives med hjælperen i `apps/web/src/weeks/dateText.ts`, så reglerne kun står ét sted i koden.

| Hvad | Sådan | Funktion |
| --- | --- | --- |
| Dag i en overskrift | «Tir. 8. dec.» | `dayLabel` |
| Dag i en sætning | «Bekræftet fre. 4. dec.» | `dayInSentence` |
| Dato uden ugedag | «8. dec.» | `dateLabel` |
| Kolonne i en uge (Bestilling) | «Tir. 8.» | `weekdayAndDateLabel` |
| Ugedag over datoen (Bestillings dagskort på telefon) | «Tir.» | `weekdayLabel` |
| Ugedag alene i en sætning | «Tilføj til torsdag» | `weekdayName` |
| Uge | «Uge 50» | `weekLabel` |
| Ugens dage inden for en måned | «7–13. dec.» | `weekDatesLabel`, `dateRangeLabel` |
| Ugens dage over et månedsskifte | «30. nov. – 6. dec.» | `weekDatesLabel`, `dateRangeLabel` |
| Periode over nytår | «Vinter 2026/27» | `yearsLabel` |
| Måned i en overskrift (Overblik) | «December», «November 2025» | `monthLabel` |
| Dag på et dokument (Høstopgørelse, udskrift af Månedsopgørelse) | «18. dec. 2026» | `documentDateLabel` |
| Periode på et dokument (Høstopgørelse) | «1. jan. – 31. dec. 2026» | `documentRangeLabel` |
| Periode, der stadig løber (Overblik) | «December, til og med 15. dec.» | `throughLabel` |
| Klokkeslæt (dansk tid) | «10.41» | `timeLabel` |

- **Midterprikken bruges ikke som skilletegn nogen steder.** Brug komma, eller sæt tingene hver for sig. En test i `apps/web/src/designRules.test.ts` fejler, hvis tegnet findes i `apps/web/src`.
- Sidehoveder om én dag (Dagens høst, Vejning): datoen «Tir. 8. dec.» og ugen som et lille, dæmpet mærke ved siden af («Uge 50»), uden tegn imellem.
- Sidehoveder om en uge (Høstliste, Bestilling, Priser): «Uge 50» og datoerne «7–13. dec.» dæmpet ved siden af, uden tegn imellem.
- I sætninger, mærker og linjer bruges almindeligt komma: «Bekræftet fre. 4. dec.», «Restaurant B, tir. 8. dec., 2.350 g», «Kasse, halv kasse, lav kasse».
- Ugedage ved en dato: man., tir., ons., tor., fre., lør., søn. Står ugedagen alene i en sætning, skrives hele ordet: «Tilføj til torsdag».
- Måneder: jan., feb., mar., apr., maj, jun., jul., aug., sep., okt., nov., dec.
- Intervaller inden for samme måned: punktum kun efter sidste tal og tankestreg uden mellemrum: «7–13. dec.».
- Intervaller over et månedsskifte: tankestreg med mellemrum, fordi begge led har måned: «30. nov. – 6. dec.», «23. mar. – 31. maj».
- Tal uden punktum har tankestreg uden mellemrum: «uge 36–48», «Vinter 2026/27».
- Årstal skrives kun, når det ikke er indeværende år, og på dokumenter som månedsopgørelsen og høstopgørelsen: «Restaurant A, november 2026», «Lavet 18. dec. 2026». En sæson over nytår vises med begge år: «Vinter 2026/27».
- Ugen starter mandag (ISO 8601).

## Ord

| Ord | Betydning |
| --- | --- |
| Kunde | Restauranterne og gårdbutikken, som høsten leveres til. |
| Økologinummer | Gårdens økologi-certificeringsnummer. Ikke «økonummer». |
| Ingen pris | En afgrøde, der ikke har en pris endnu. |
| Pris for alle kunder | Standardprisen for en afgrøde. Den gælder for alle kunder, der ikke har en egen pris. |
| Egen pris | En kundes egen pris for en afgrøde, fx «egen pris for Gårdbutik». Den gælder kun for kunden og går forud for prisen for alle kunder. Kundepriser er overskriften på Priser. |
| Med leveringsgebyr | En kunde, der faktureres og har «Kan få leveringsgebyr» slået til. Står i kundelisten: «Faktureres, med leveringsgebyr». |
| Mangler pris | En vejning uden gyldig pris. Står til 0 kr. I Vejning vises det også, før vejningen gemmes. |
| Tara, brutto, netto | Tara er de tomme beholdere, brutto er det, vægten viser, og netto er brutto minus tara. Det er netto, der faktureres. |
| Linje uden vejning | Ting, der ikke vejes, fx blomster: tekst, antal, pris pr. stk. og kunde. |
| Venter | Gemt på enheden, ikke sendt endnu. Vejninger, høstmarkeringer, linjer uden vejning og leveringsgebyrets kontakt i Vejning (US-OF-02). |
| At høste | Antal afgrøder pr. køkken på en dag i Bestilling. Flere beholdere af samme afgrøde tæller som én. |
