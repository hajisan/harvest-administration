# Navigation

Status: agreed 2026-12-09 from the design prototype, updated 2026-12-10: gardeners read the price list (US-PR-01 AC6), and with the head gardener's answers (Priser on the gardener's phone, Vejning, things to harvest per day), and 2026-12-15 with the list of missing prices (US-VE-03), and 2026-12-16 with customer prices on Priser (US-PR-03), correcting a weighing on Vejning (US-VE-02) and the kitchen's own prices on Bestilling (US-PR-02), and 2026-12-17 with the delivery fee on Vejning and Månedsopgørelse (US-PR-07), and 2026-12-18 with Høstopgørelse for the organic inspection (US-OV-05) and Ny prisperiode (US-PR-06). Screen names are the Danish UI texts. Roles are described in ADR-0006 and the user stories in `docs/krav/user-stories.md`.

## Tabs per role

A user can hold several roles, and the tabs add up.

| Role | Tabs |
| --- | --- |
| `GARDENER` | Høstliste, Dagens høst, Vejning, Priser (read only) |
| `KITCHEN` | Bestilling |
| `ADMIN` | Priser, Overblik |

- **Bestilling** is the kitchen's one page: a week grid with the crops that can be ordered as rows and the days as columns. Each cell shows both kitchens' orders, each crop shows its containers and what is left to order, and each day shows the number of things to harvest (US-BE-01, US-BE-02). On a phone it shows one day at a time. It shows no total price, only "Leveret indtil nu" from the week's weighings (US-BE-01, US-PR-02). The price per kg is the kitchen's own for the delivery day: its customer's own price, else the price for all customers, else none (US-PR-02). A crop's row shows it after the containers when it is the same all week, and the panel and the phone's sheet show the chosen day's price. A crop without a price shows none, never «0 kr.» or «Mangler pris».
- **Priser** is the price list (US-PR-01). `ADMIN` sets, corrects and deletes prices there. `GARDENER` without `ADMIN` sees the same list read only, without the form and without buttons to create, correct or delete, as the head gardener confirmed on 2026-12-10. `KITCHEN` has no tab and sees its own prices on the order page (US-PR-02).
- **Customer prices** are on Priser under the chosen crop's price for every customer (US-PR-03). The style guide has no board for them, so the layout was agreed on 2026-12-16 from CustomerFilter's Priser variant: a row of customer buttons with the letter disc and the full name, without «Alle», chooses whose prices are shown, then the customer's own periods, or «Restaurant B bruger prisen for alle kunder». `ADMIN` gives the customer its own price behind the closed button «Sæt egen pris for Restaurant B», with an optional «Til uge». In the list on the left, line 2 of a crop says when a customer has its own price today, e.g. «Fra uge 20, egen pris for Gårdbutik». `GARDENER` without `ADMIN` sees the same read only. `KITCHEN` cannot read customer prices at all (403), so one kitchen never sees another customer's price.
- **Ny prisperiode** is a page under Priser, `/priser/ny-periode`, for `ADMIN` only, opened with «Ny prisperiode» in Priser's page header (US-PR-06). It has no tab. The style guide has no board for it, so the layout was agreed on 2026-12-18: «Fra uge» and «År», which start on next week, then the crops on the left with the prices valid the week before copied, and the chosen crop's price on the right, as a new view with a back button on a phone. Line 2 of a crop says what happens: «Fortsætter, 12 kr. pr. kg» for an unchanged price, «Ændret fra 12 kr. pr. kg», or «Slutter uge 29, kopieres» for an unchanged price that ends the day before. Only changed prices and prices that would end are saved, so an unchanged price is not split into a new period. The screen's one primary button, «Gem 5 priser fra uge 30», is fixed at the bottom, above the bottom navigation on a phone, and is disabled while nothing is changed. Crops without a price the week before, archived crops, crops that already have a price from the week and customer prices are not copied. «Tilbage til Priser» leaves without saving.
- **The list of missing prices** is on Priser, for `ADMIN` only (US-VE-03). While weighings are missing a price, a banner at the top says how many, «3 vejninger mangler pris», with the button «Sæt pris». It opens the list grouped by crop, with customer, date and net weight for each weighing, and a crop opens the price panel for its oldest weighing in place. On Vejning, «Mangler pris» stands on the weighing under «Vejet i dag» for every gardener, and `ADMIN` can tap it to open the same panel there. Overblik and Månedsopgørelse show it the same way when they are built (US-OV-01, US-MO-01).
- **Vejning** has a switch "Leveret af gartner" in the page header for each customer with "Kan få leveringsgebyr" turned on (US-PR-07) and "Linje uden vejning" for things that are not weighed (US-MO-04). «+ Tilføj» opens a menu with «Ny vejning uden bestilling» and «Linje uden vejning», each with its icon. The line is a sheet with «Tekst», «Antal», «Pris pr. stk.», the invoiced customers and the amount, and is dated today on the device. The style guide has no board for the day's lines, so it was agreed on 2026-12-18: a group «Uden vejning» under «Vejet i dag» in the list, shown only when there are lines, where each row opens the sheet to change it or «Slet linje», which asks «Slet linje?» first.
- **Correcting a weighing** is on Vejning (US-VE-02), as the style guide's WeighingSheet and README describe it: a row under «Vejet i dag» has a chevron and opens the weighing in the middle and right columns on an iPad, and as a sheet on a phone, with crop, customer, container, number and weight filled in, «Gem ændring», «Slet vejning» and «Historik» with every change. The crop and customer of a weighing on an order line or from the spreadsheet are shown, not chosen. On a partly weighed line, each row of «Vejet tidligere i dag» has a delete button. Deleting asks «Slet vejning?», and the toast offers «Fortryd». A page to restore deleted weighings later (the style guide's «Vejning → Historik») is a later story. `ADMIN` corrects weighings from other days through the API until a screen for it is built.
- **Overblik** has Månedsopgørelse as a tab (US-OV-01, US-MO-01). Overview and monthly statement are for `ADMIN` only, both in the navigation and in the API. For a customer with «Kan få leveringsgebyr», Månedsopgørelse has «Leveringsdage» under the month, with a checkbox for each day with weighings, and the days with the fee are lines under «Levering» below the crop lines, as agreed on 2026-12-17 (US-PR-07). The style guide's board shows «Leveringsdage» but not the lines. Lines without a weighing are under «Andet» below «Levering», as on the board, each with «Fra Vejning» or «Tilføjet på opgørelsen» and its date under the text, and «Tilføj linje» adds a forgotten one with a date in the month (US-MO-04). A line opens the same sheet as in Vejning to be changed or removed.
- **Høstopgørelse** is the third tab under Overblik, for `ADMIN` only, in the navigation and in the API (US-OV-05). The style guide has no board for it, so the layout was agreed on 2026-12-18: like Månedsopgørelse, the record on the left and on the right the period (Uge, Måned, År or Periode as on Overblik, the year first) and «Udskriv». The record has the farm's name, the organic certification number, the period and the day it was made, a summary per customer in grams and kg, and one table per week and customer like the farm's weekly tabs: crops grouped by category as rows, Monday to Saturday as columns (Sunday too when something was weighed on a Sunday), net grams in each cell and a total per row, per day and per week. Weight only, no prices. «Udskriv» prints it on A4 in portrait, each week and customer on a page of its own, without navigation or buttons, so it can be saved as PDF.

## Settings (gear icon)

Only `ADMIN` sees the gear. It opens one page with a menu on the left and the content on the right.

| Menu | Content |
| --- | --- |
| Grunddata | Crops, customers with their tag, containers, seasons (US-MD-01 to US-MD-04, US-MD-07) |
| Organisation | Among other things the organic certification number (US-MD-05), the farm's logo (US-MD-06) and the delivery fee amount (US-PR-07) |
| Brugere | Users and roles (US-AU-02, US-AU-03) |
| Import | Import of the spreadsheet data (US-IM-01) |

Only `ADMIN` creates and changes master data. All roles in the organisation can read it, because the harvest plan, orders and weighing use it.

## Profile menu

All roles have a profile menu. It opens from the user's initials at the top and has "Skift adgangskode" and "Log ud" (US-AU-05).

## Phone and iPad

- iPad is used in landscape (1180×820), phone in portrait (390×844).
- On a phone the bottom navigation shows the tabs of the user's role. A user with both `ADMIN` and `GARDENER` sees only the gardener's tabs. `KITCHEN` sees Bestilling.
- For `GARDENER` the bottom navigation has four tabs: Høstliste, Dagens høst, Vejning and Priser, because the farm shop manager looks up prices in the farm shop.
- Admin functions on a phone are US-AU-07 (Could). Until it is built, a user with only `ADMIN` sees a message on a phone that the admin functions are used on an iPad or a computer.
- The browser checks in `CLAUDE.md` and `README.md` use iPad in landscape (1180×820).
