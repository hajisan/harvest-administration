# User stories

User stories for the MVP with acceptance criteria and MoSCoW priority. Each story is tracked as one GitHub issue, linked in the overview. The issue is where acceptance criteria are ticked off. Example data in the stories (customers, crops, weights, prices) is fictional.

Requirement IDs (e.g. `F-VE-01`, `BR-05`) refer to the functional requirements kept with the project's private notes.

## Priorities and milestones

| Priority | Milestone | Due |
| --- | --- | --- |
| Must | MVP for evaluation | 2026-12-21 |
| Should | Feature freeze or v1.0.0 | 2026-12-28 or 2027-01-08 |
| Could | v1.0.0 | 2027-01-08 |

Most Should stories belong to Feature freeze. US-MD-06, US-PR-08, US-OV-03, US-HL-05, US-HL-06, US-VE-05 and US-OF-05 are planned for v1.0.0. The milestone on the issue is the one that counts.

## Definition of done

- All acceptance criteria are met and covered by tests (unit tests for business rules, integration tests for the API).
- The OpenAPI document is updated, and the generated client in the web app is regenerated.
- The UI works on Safari on iPad and iPhone and on Chrome on Android: large touch targets, numeric keyboard for numbers, Danish texts and number formats.
- Only the roles named in the story have access, and access is scoped to the user's organisation.
- No real prices, quantities or names in code, tests, seed data or docs.
- CI is green, and the PR is reviewed and merged into `main` with `Closes #NN`.

## Overview

| ID | Issue | Title | Area | Priority | Requirements |
| --- | --- | --- | --- | --- | --- |
| US-AU-01 | [#14](https://github.com/hajisan/harvest-administration/issues/14) | Log in and log out | Auth | Must | F-BR-01 |
| US-AU-02 | [#15](https://github.com/hajisan/harvest-administration/issues/15) | Admin creates users and assigns roles | Auth | Must | F-BR-02, F-BR-03, F-BR-04, BR-12 |
| US-AU-03 | [#16](https://github.com/hajisan/harvest-administration/issues/16) | Admin resets a password | Auth | Must | F-BR-03 |
| US-AU-04 | [#18](https://github.com/hajisan/harvest-administration/issues/18) | Enforce roles and organisation scope | Auth | Must | BR-09, BR-11 |
| US-AU-05 | [#74](https://github.com/hajisan/harvest-administration/issues/74) | User changes their own password | Auth | Should | ADR-0006 |
| US-AU-06 | [#75](https://github.com/hajisan/harvest-administration/issues/75) | First administrator chooses their own password | Auth | Must | ADR-0006, ADR-0008 |
| US-AU-07 | [#93](https://github.com/hajisan/harvest-administration/issues/93) | Use admin functions on a phone | Auth | Could | Navigation |
| US-MD-01 | [#19](https://github.com/hajisan/harvest-administration/issues/19) | Manage crops with category and plant family | Master data | Must | F-GD-01, F-GD-02 |
| US-MD-02 | [#20](https://github.com/hajisan/harvest-administration/issues/20) | Manage customers | Master data | Must | F-GD-04 |
| US-MD-03 | [#21](https://github.com/hajisan/harvest-administration/issues/21) | Manage containers with tare | Master data | Must | F-GD-05, F-GD-08 |
| US-MD-04 | [#22](https://github.com/hajisan/harvest-administration/issues/22) | Define seasons in weeks | Master data | Must | F-GD-06, BR-08 |
| US-MD-05 | [#23](https://github.com/hajisan/harvest-administration/issues/23) | Show the organic certification number | Master data | Must | F-GD-07 |
| US-MD-06 | [#24](https://github.com/hajisan/harvest-administration/issues/24) | Add photos of crops and containers and the farm's logo | Master data | Should | F-GD-03 |
| US-MD-07 | [#104](https://github.com/hajisan/harvest-administration/issues/104) | Choose a customer's tag | Master data | Should | F-GD-09 |
| US-MD-08 | [#110](https://github.com/hajisan/harvest-administration/issues/110) | Show a season across the new year with both years | Master data | Should | F-GD-06, BR-08 |
| US-PR-01 | [#25](https://github.com/hajisan/harvest-administration/issues/25) | Set a price per kg with a validity period | Prices | Must | F-PR-01, F-PR-02, BR-03 |
| US-PR-02 | [#26](https://github.com/hajisan/harvest-administration/issues/26) | Kitchens see the price per kg when ordering | Prices | Must | F-PR-07 |
| US-PR-03 | [#27](https://github.com/hajisan/harvest-administration/issues/27) | Set an individual price per customer | Prices | Should | F-PR-03 |
| US-PR-04 | [#28](https://github.com/hajisan/harvest-administration/issues/28) | Add a note to a price difference | Prices | Should | F-PR-04 |
| US-PR-05 | [#29](https://github.com/hajisan/harvest-administration/issues/29) | See last year's price | Prices | Should | F-PR-05 |
| US-PR-06 | [#30](https://github.com/hajisan/harvest-administration/issues/30) | Copy prices from the previous period | Prices | Should | F-PR-06 |
| US-PR-07 | [#31](https://github.com/hajisan/harvest-administration/issues/31) | Manage the delivery fee | Prices | Should | F-PR-08, F-PR-09, F-MO-03 |
| US-PR-08 | [#165](https://github.com/hajisan/harvest-administration/issues/165) | Browse prices week by week | Prices | Should | F-PR-01 |
| US-VE-01 | [#32](https://github.com/hajisan/harvest-administration/issues/32) | Register a weighing with container tare | Weighing | Must | F-VE-01, F-VE-02, F-VE-03, F-VE-06 |
| US-VE-02 | [#33](https://github.com/hajisan/harvest-administration/issues/33) | Edit or delete a weighing with history | Weighing | Must | F-VE-05, BR-10 |
| US-VE-03 | [#34](https://github.com/hajisan/harvest-administration/issues/34) | Resolve weighings without a price | Weighing | Must | BR-05, F-IM-03 |
| US-VE-04 | [#35](https://github.com/hajisan/harvest-administration/issues/35) | Weigh what was harvested today | Weighing | Must | F-VE-04, F-VE-07 |
| US-VE-05 | [#169](https://github.com/hajisan/harvest-administration/issues/169) | Admin registers a weighing on any day | Weighing | Should | F-VE-05, BR-10 |
| US-OV-01 | [#36](https://github.com/hajisan/harvest-administration/issues/36) | Totals per period and customer | Overview | Must | F-OV-01, F-OV-05, BR-07 |
| US-OV-02 | [#37](https://github.com/hajisan/harvest-administration/issues/37) | Totals per crop with filter and search | Overview | Must | F-OV-02 |
| US-OV-03 | [#38](https://github.com/hajisan/harvest-administration/issues/38) | Compare harvest plan with harvest record | Overview | Should | F-OV-03 |
| US-OV-04 | [#39](https://github.com/hajisan/harvest-administration/issues/39) | Edit a weighing from the overview | Overview | Could | F-OV-04 |
| US-OV-05 | [#105](https://github.com/hajisan/harvest-administration/issues/105) | Harvest record for the organic inspection | Overview | Must | F-OV-06, F-GD-07, BR-10 |
| US-MO-01 | [#40](https://github.com/hajisan/harvest-administration/issues/40) | Monthly statement per customer | Monthly statement | Must | F-MO-01, F-MO-02, BR-06, BR-07 |
| US-MO-02 | [#41](https://github.com/hajisan/harvest-administration/issues/41) | Export the monthly statement | Monthly statement | Should | F-MO-04 |
| US-MO-03 | [#42](https://github.com/hajisan/harvest-administration/issues/42) | Send an invoice from the system | Monthly statement | Could | F-MO-05 |
| US-MO-04 | [#106](https://github.com/hajisan/harvest-administration/issues/106) | Register lines without a weighing | Monthly statement | Should | F-MO-06 |
| US-MO-05 | [#187](https://github.com/hajisan/harvest-administration/issues/187) | Keep a sent monthly statement as a locked version | Monthly statement | Could | D4 |
| US-IM-01 | [#43](https://github.com/hajisan/harvest-administration/issues/43) | Import the 2026 spreadsheet data | Import | Must | F-IM-01, F-IM-02, F-IM-03 |
| US-HL-01 | [#44](https://github.com/hajisan/harvest-administration/issues/44) | Create the week's harvest plan from last week | Harvest plan | Must | F-HL-01 |
| US-HL-02 | [#45](https://github.com/hajisan/harvest-administration/issues/45) | Set status and quantity per crop | Harvest plan | Must | F-HL-02, F-HL-03 |
| US-HL-03 | [#46](https://github.com/hajisan/harvest-administration/issues/46) | Walk the field by category on a phone | Harvest plan | Must | F-HL-04, F-HL-08 |
| US-HL-04 | [#47](https://github.com/hajisan/harvest-administration/issues/47) | Change status and quantity for several crops at once | Harvest plan | Should | F-HL-05 |
| US-HL-05 | [#48](https://github.com/hajisan/harvest-administration/issues/48) | Reserve a crop for one customer | Harvest plan | Should | F-HL-06 |
| US-HL-06 | [#49](https://github.com/hajisan/harvest-administration/issues/49) | Confirm the harvest plan | Harvest plan | Should | F-HL-07 |
| US-HL-07 | [#163](https://github.com/hajisan/harvest-administration/issues/163) | Add several crops to the harvest plan at once | Harvest plan | Should | F-HL-05 |
| US-BE-01 | [#50](https://github.com/hajisan/harvest-administration/issues/50) | Kitchen orders from the harvest plan | Orders | Must | F-BE-01, F-BE-02, F-BE-03 |
| US-BE-02 | [#51](https://github.com/hajisan/harvest-administration/issues/51) | Kitchens see each other's orders | Orders | Must | F-BE-04, BR-09 |
| US-BE-03 | [#52](https://github.com/hajisan/harvest-administration/issues/52) | Gardener registers an order for a kitchen | Orders | Could | F-BE-05 |
| US-DH-01 | [#53](https://github.com/hajisan/harvest-administration/issues/53) | Mark today's harvest per customer | Today's harvest | Must | F-DH-01, F-DH-02, F-DH-03 |
| US-OF-01 | [#54](https://github.com/hajisan/harvest-administration/issues/54) | Never lose an entry on a flaky connection | Offline | Must | NFR Reliability |
| US-OF-02 | [#55](https://github.com/hajisan/harvest-administration/issues/55) | Queue weighings and harvest marks offline | Offline | Should | NFR Reliability |
| US-OF-03 | [#94](https://github.com/hajisan/harvest-administration/issues/94) | Edit the harvest plan offline on a phone | Offline | Could | NFR Reliability |
| US-OF-04 | [#164](https://github.com/hajisan/harvest-administration/issues/164) | Refresh the page's data from the app | Offline | Should | NFR Reliability |
| US-OF-05 | [#171](https://github.com/hajisan/harvest-administration/issues/171) | Queue harvest marks, unweighed lines and the delivery fee offline | Offline | Should | NFR Reliability |
| US-FB-01 | [#143](https://github.com/hajisan/harvest-administration/issues/143) | Report a bug or a wish from the app | Feedback | Should | NFR Supportability |
| US-ON-01 | [#146](https://github.com/hajisan/harvest-administration/issues/146) | Know what to do first on an empty page | Onboarding | Could | NFR Usability |

Total: 28 Must, 22 Should, 7 Could.

## Stories

### US-AU-01 Log in and log out

**Area:** Auth · **Priority:** Must · **Requirements:** F-BR-01, ADR-0006

As a **user**,
I want to **log in with my e-mail and password and log out again**,
so that **only people from the farm and its kitchens can use the app**.

**Acceptance criteria**

1. *Given* a user with a valid e-mail and password, *when* they log in, *then* a session is created and they land on the start page for their role.
2. *Given* a wrong password, *when* they log in, *then* they see a general error message that does not reveal whether the e-mail exists.
3. *Given* five failed attempts in a row, *when* they try again, *then* login is blocked for a short period.
4. *Given* a logged-in user, *when* they log out, *then* the session is invalidated and protected pages and API calls are rejected.
5. *Given* a state-changing API call without a valid CSRF token, *when* it is sent, *then* it is rejected (403).

### US-AU-02 Admin creates users and assigns roles

**Area:** Auth · **Priority:** Must · **Requirements:** F-BR-02, F-BR-03, F-BR-04, BR-12

As an **admin**,
I want to **create users and give them one or more roles**,
so that **gardeners and kitchens get the right access without self-registration**.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I create a user with name, e-mail, a temporary password and the roles `GARDENER` and `ADMIN`, *then* the user can log in and has the permissions of both roles.
2. Moved (2026-12-07): linking a `KITCHEN` user to a customer is now US-MD-02 AC4, and ordering for that customer is US-BE-01 AC5, because neither customers nor orders exist when this story is built.
3. *Given* I am not `ADMIN`, *when* I try to create a user or change roles, *then* the request is rejected (403).
4. *Given* an e-mail that already exists, *when* I create a user with it, *then* it is rejected with a clear message.
5. *Given* a user who no longer works at the farm, *when* I deactivate them, *then* they cannot log in, but their history is kept.

### US-AU-03 Admin resets a password

**Area:** Auth · **Priority:** Must · **Requirements:** F-BR-03

As an **admin**,
I want to **set a new temporary password for a user**,
so that **a user who has forgotten their password can get back in without e-mail reset**.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I reset a user's password, *then* the old password stops working, and the user's active sessions are ended.
2. *Given* a user with a temporary password, *when* they log in, *then* they must choose a new password before they can continue.
3. Passwords are stored only as hashes and never shown or logged.

### US-AU-04 Enforce roles and organisation scope

**Area:** Auth · **Priority:** Must · **Requirements:** BR-09, BR-11, BR-12, ADR-0005 · **Depends on:** US-PR-01, US-PR-02, US-PR-03, US-PR-07, US-VE-01, US-VE-02, US-HL-01, US-HL-02, US-BE-01, US-MD-07, US-OV-05, US-MO-04

As the **farm**,
I want **each role to see and change only what it is allowed to**,
so that **prices and harvest records cannot be changed by mistake**.

**Acceptance criteria**

1. *Given* I am `KITCHEN`, *when* I try to change a price, a harvest plan or a weighing through the API, *then* the request is rejected (403).
2. *Given* I am `GARDENER` without `ADMIN`, *when* I try to change a price or the delivery fee amount, *then* the request is rejected (403).
3. *Given* I am `KITCHEN`, *when* I open the app, *then* I only see the order page, with prices and the delivered amount for my own customer, and the profile menu.
4. *Given* two organisations in the database, *when* a user from one requests data, *then* data from the other organisation is never returned.
5. Integration tests cover each rule above.

**Rules decided for the whole API (2026-12-22)**

- **What a kitchen reads.** `KITCHEN` reads the order page's data (US-BE-01), its own farm's name and master data. It cannot read the price list or the harvest plans (403). The order page shows the kitchen its own prices (US-PR-02) and the crops it can order. With the price list, a kitchen with its own price could see what the other kitchen pays.
- **Another organisation's id.** A record in another organisation is not found (404), both by its own id and when a request names it. There are two exceptions, which answer the same whether the id is in another organisation, in one's own or does not exist, so they reveal nothing:
  - A container on a harvest plan item or an order line must be one of the crop's own, and any other is rejected (400). When several crops are changed at once, the crops that cannot use the container are listed as not changed (US-HL-04).
  - A kitchen orders only for its own customer, and any other is rejected (403, US-BE-01).
- **Who may call each endpoint** is the table in `apps/api/src/test/java/dk/harvestadmin/AccessTable.java`, which is tested against the running API. A new endpoint needs a line there.

**How this story is delivered**

This story is both a rule and a closing PR.

- **The rule.** Every story that adds endpoints also adds integration tests for roles and organisation scope by the criteria above: which roles are rejected (403) on writes, and that data from another organisation is never returned (404 by id, absent from lists). This holds even when the story does not say so. The stories under "Depends on" carry it as an explicit criterion marked "(US-AU-04)".
- **The closing PR.** When those stories are merged, a small PR closes this story with two cross-cutting tests: a guard test that discovers every endpoint automatically and checks that each one requires a role, except an explicit list of public endpoints (login, logout, health, OpenAPI), and a test with two organisations over every reading endpoint.

### US-AU-05 User changes their own password

**Area:** Auth · **Priority:** Should · **Requirements:** ADR-0006 · **Depends on:** US-AU-03

As a **user**,
I want to **change my own password**,
so that **I can replace it if I think someone else knows it, without asking an admin**.

**Acceptance criteria**

1. *Given* I am logged in, *when* I open "Skift adgangskode" from the profile menu and enter my current password and a new one twice, *then* the new password works and the old one stops working. The profile menu opens from my initials at the top of the page and also has "Log ud".
2. *Given* I am logged in on several devices, *when* I change my password on one of them, *then* my sessions on the other devices are ended, and I stay logged in on this one.
3. *Given* I enter a wrong current password, *when* I save, *then* the change is rejected, and the attempt counts as a failed login.
4. The page is reachable in at most two taps from any page, on phone and iPad.
5. The password fields on the login page and on `/skift-adgangskode` have a "Vis/skjul adgangskode" toggle.
6. The login page shows the text "Glemt adgangskode? Kontakt en administrator."

### US-AU-06 First administrator chooses their own password

**Area:** Auth · **Priority:** Must · **Requirements:** ADR-0006, ADR-0008 · **Depends on:** US-AU-03

As the **farm**,
I want **the first administrator to choose their own password at the first login**,
so that **the password from the environment (`BOOTSTRAP_ADMIN_PASSWORD`) is not used in daily work**.

**Acceptance criteria**

1. *Given* the first administrator is created from the `BOOTSTRAP_*` variables, *when* they log in for the first time, *then* they must choose a new password before they can continue, as in US-AU-03.
2. *Given* the first administrator has chosen their own password, *when* someone logs in with the bootstrap password, *then* the login is rejected, even though the variable is still set.
3. The README says that the bootstrap password is temporary.

### US-AU-07 Use admin functions on a phone

**Area:** Auth · **Priority:** Could · **Requirements:** Navigation · **Depends on:** US-PR-01, US-OV-01, US-MO-01

As an **admin**,
I want to **use Priser, Overblik and the settings on my phone**,
so that **I can fix a price or check a statement when I am not at the office**.

**Acceptance criteria**

1. *Given* I am `ADMIN` and `GARDENER` on a phone, *when* I open the app, *then* I can reach Priser, Overblik and the settings, and the bottom navigation still shows only the gardener's tabs.
2. *Given* an admin page on a phone held upright (390×844), *then* it can be used without zooming or scrolling sideways.
3. *Given* I am not `ADMIN`, *then* the admin entries are not shown on the phone.

### US-MD-01 Manage crops with category and plant family

**Area:** Master data · **Priority:** Must · **Requirements:** F-GD-01, F-GD-02 · **Depends on:** US-MD-03

As the **head gardener (admin)**,
I want to **create and edit crops with name, variety, category, plant family and expected season in weeks**,
so that **the harvest plan, weighing and prices use one shared list of crops**.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I create the crop "Kale, Red Russian" in category "Cabbages" and plant family "Brassicaceae" with expected weeks 30–48, *then* it can be chosen in harvest plan, weighing and price list.
2. *Given* a crop name that already exists in the organisation, *when* I save it, *then* it is rejected.
3. *Given* a crop that has weighings, *when* I no longer grow it, *then* I can archive it, it disappears from choices, and its history is kept.
4. Categories and plant families can be created and renamed.
5. *Given* I am `ADMIN` and a crop, *when* I link it to the containers "Crate" and "Half crate", *then* only those can be chosen for it in the harvest plan and orders.
6. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create or change a crop, category or plant family through the API, *then* the request is rejected (403). All roles in the organisation can read master data, because the harvest plan, orders and weighing use it (US-AU-04).

### US-MD-02 Manage customers

**Area:** Master data · **Priority:** Must · **Requirements:** F-GD-04, F-MO-02 · **Depends on:** US-AU-02

As the **head gardener (admin)**,
I want to **manage the customers we deliver to and mark which of them are invoiced**,
so that **harvest is registered per customer and only invoiced customers get a monthly invoice basis**.

**Acceptance criteria**

1. *Given* the customers "Restaurant A", "Restaurant B" and "Farm shop", *when* I open the customer list, *then* I see all three, and each can be marked "invoiced" or "not invoiced".
2. *Given* a new customer, *when* I create it, *then* it can be chosen in weighing, prices and overview.
3. *Given* a customer with history, *when* I archive it, *then* it disappears from choices, and its history is kept.
4. *Given* I am `ADMIN` and a user with role `KITCHEN`, *when* I link them to a customer in user administration, *then* the link is saved, and only `KITCHEN` users can be linked to a customer.
5. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create or change a customer through the API, *then* the request is rejected (403). All roles in the organisation can read master data, because the harvest plan, orders and weighing use it (US-AU-04).

### US-MD-03 Manage containers with tare

**Area:** Master data · **Priority:** Must · **Requirements:** F-GD-05, F-GD-08

As the **head gardener (admin)**,
I want to **create containers with their empty weight**,
so that **the tare is subtracted automatically when I weigh**.

**Acceptance criteria**

1. *Given* I create container "Crate" with a tare of 1,800 g and "Half crate" with 650 g, *when* I save, *then* both can be chosen when weighing.
2. *Given* a tare of 0 g or less, or a missing name, *when* I save, *then* it is rejected.
3. *Given* I press save, *when* the container is stored, *then* I see a confirmation.
4. *Given* a container is changed, *when* old weighings are shown, *then* their net weight does not change (the tare used is stored on the weighing).
5. *Given* I am `ADMIN`, *when* I create or change a container, *then* I choose its icon from a fixed set, and the icon is shown with the container in the harvest plan, today's harvest and weighing.
6. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create or change a container through the API, *then* the request is rejected (403). All roles in the organisation can read master data, because the harvest plan, orders and weighing use it (US-AU-04).

### US-MD-04 Define seasons in weeks

**Area:** Master data · **Priority:** Must · **Requirements:** F-GD-06, BR-08, ADR-0005

As the **head gardener (admin)**,
I want to **define the farm's own seasons by week numbers**,
so that **seasons can be moved from year to year and used for prices and harvest plans**.

**Acceptance criteria**

1. *Given* I define "Winter" as week 49 to week 12, *when* I save, *then* the season spans the turn of the year.
2. *Given* a season that spans the year, *when* the year is shown, *then* it belongs to the year it starts in (to be confirmed with the farm).
3. *Given* seasons for one organisation, *when* another organisation is used, *then* it has its own seasons.
4. Week numbers follow ISO 8601.
5. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create or change a season through the API, *then* the request is rejected (403). All roles in the organisation can read master data, because the harvest plan, orders and weighing use it (US-AU-04).

### US-MD-05 Show the organic certification number

**Area:** Master data · **Priority:** Must · **Requirements:** F-GD-07

As a **gardener**,
I want **the farm's organic certification number to be stored once and shown on the harvest plan and the harvest record**,
so that **the documentation for the organic inspection is complete**.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I enter the certification number in the organisation settings, *then* it is shown on the harvest plan, the harvest record and the monthly statement.
2. The number in tests and seed data is fictional.

### US-MD-06 Add photos of crops and containers and the farm's logo

**Area:** Master data · **Priority:** Should · **Requirements:** F-GD-03

As the **head gardener (admin)**,
I want to **add a photo to a crop or a container and upload the farm's logo**,
so that **new helpers and kitchens can recognise them, and the app shows the farm's own logo**.

**Acceptance criteria**

1. *Given* a crop, *when* I upload a photo from the phone, *then* it is shown in the harvest plan and the order view.
2. *Given* a container, *when* I upload a photo from the phone, *then* it is shown instead of the container's icon in the harvest plan, today's harvest and weighing.
3. Photos and the logo are uploaded, resized and stored the same way, so lists stay fast on mobile data.
4. *Given* I am `ADMIN`, *when* I upload the farm's logo in the organisation settings, *then* it is shown in the top bar and on the login page. *Given* no logo, *then* the farm's name is shown as text in its place.
5. The images are included in the backup, and the PWA can show them offline.

### US-MD-07 Choose a customer's tag

**Area:** Master data · **Priority:** Should · **Requirements:** F-GD-09 · **Depends on:** US-MD-02

As the **head gardener (admin)**,
I want to **choose a tag for each customer**,
so that **customers are easy to tell apart everywhere in the app**.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I create or edit a customer, *then* I can choose the colour of its tag from a fixed set of eight colours. The tag shows the first letter of the customer's name in that colour and is shown everywhere the customer is shown.
2. *Given* I have not chosen a colour, *when* the customer is created, *then* it gets a colour automatically that no other active customer in the organisation has.
3. *Given* a colour that another active customer in the organisation has, *when* I choose it, *then* it is rejected with a clear message.
4. *Given* eight active customers in the organisation, *when* I create a ninth, *then* it is rejected (409) with a clear message.
5. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to change a customer's tag through the API, *then* the request is rejected (403). *Given* a customer in another organisation, *when* I change its tag by id, *then* the request answers 404, and its colour does not count when colours are assigned in my organisation (US-AU-04).

### US-MD-08 Show a season across the new year with both years

**Area:** Master data · **Priority:** Should · **Requirements:** F-GD-06, BR-08 · **Depends on:** US-MD-04

As the **head gardener (admin)**,
I want **a season that spans the new year to be shown with both years**,
so that **it is clear that winter is December one year and January and February the next**.

**Acceptance criteria**

1. *Given* "Winter" from week 49 to week 12, *when* I view the seasons for 2026, *then* it is shown as "Winter 2026/27" with its dates.

### US-PR-01 Set a price per kg with a validity period

**Area:** Prices · **Priority:** Must · **Requirements:** F-PR-01, F-PR-02, BR-03, BR-04, ADR-0004

As the **head gardener (admin)**,
I want to **set the price per kg for a crop for a period, for both kitchens at once**,
so that **the price is kept in one place and used automatically when weighing**.

**Acceptance criteria**

1. *Given* "Spinach" has no price, *when* I set 100 kr./kg from week 20 for both restaurants, *then* weighings from that date get that price.
2. *Given* a price valid from week 20, *when* I set a new price from week 30, *then* the first price ends the day before week 30, and the periods do not overlap.
3. *Given* two prices for the same crop and customer with overlapping periods, *when* they are saved, *then* the database rejects it (exclusion constraint), and I see a clear message.
4. *Given* a price is changed, *when* weighings from before the change are shown, *then* they keep the price that was valid on their date.
5. Number fields open a numeric keyboard.
6. *Given* I am `GARDENER` without `ADMIN`, *when* I try to create or change a price, *then* the request is rejected (403), and I can only view the price list.
7. *Given* I am `KITCHEN`, *when* I try to create, change or delete a price through the API, *then* the request is rejected (403). *Given* a price in another organisation, *when* I list prices or open, change or delete it by id, *then* it is not in the list, and the request answers 404 (US-AU-04).

### US-PR-02 Kitchens see the price per kg when ordering

**Area:** Prices · **Priority:** Must · **Requirements:** F-PR-07 · **Depends on:** US-BE-01

As a **kitchen**,
I want to **see the price per kg on the order page**,
so that **I know the prices when I order**.

**Acceptance criteria**

1. *Given* I am `KITCHEN`, *when* I open the order page, *then* each crop shows the price per kg that applies to my customer that week. *Given* the price changes during the week, *then* the days from the change show the new price. There is no separate price list page for kitchens. The admin's price list is its own page (US-PR-01).
2. *Given* I am `KITCHEN`, *then* the prices are read-only, and edit calls are rejected (403).
3. *Given* a different price for the other kitchen, *when* I view the order page, *then* I only see my own prices.
4. *Given* prices in another organisation, *when* I open the order page as `KITCHEN`, *then* none of them are in the list (US-AU-04).

### US-PR-03 Set an individual price per customer

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-03

As the **head gardener (admin)**,
I want to **give a customer its own price for a crop**,
so that **the farm shop gets a lower price and the restaurants can differ when the quality differs**.

**Acceptance criteria**

1. *Given* a shared price for both restaurants, *when* I set a separate price for "Restaurant B", *then* "Restaurant B" uses its own price, and "Restaurant A" keeps the shared price.
2. *Given* the farm shop, *when* I set its price, *then* it applies only to weighings for the farm shop.
3. The no-overlap rule from US-PR-01 holds per crop and customer.
4. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create, change or delete a customer price through the API, *then* the request is rejected (403). *Given* a customer price or a customer in another organisation, *when* I list customer prices or use it by id, *then* it is not in the list, and the request answers 404 (US-AU-04).

### US-PR-04 Add a note to a price difference

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-04

As the **head gardener (admin)**,
I want to **write a note when customers have different prices**,
so that **it is clear why, for example lower quality for purée**.

**Acceptance criteria**

1. *Given* an individual price, *when* I add a note, *then* the note is shown next to the price in the price list and on the monthly statement line.

### US-PR-05 See last year's price

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-05

As the **head gardener (admin)**,
I want to **see what a crop cost in the same period last year**,
so that **I can set this year's price from experience**.

**Acceptance criteria**

1. *Given* a crop had a price in week 30 last year, *when* I set a price for week 30 this year, *then* last year's price is shown next to the field.
2. *Given* no price last year, *then* nothing is shown.

### US-PR-06 Copy prices from the previous period

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-06

As the **head gardener (admin)**,
I want to **start a new price period from the prices of the previous one**,
so that **I only adjust the prices that change, as I do in the spreadsheet today**.

**Acceptance criteria**

1. *Given* prices for a period, *when* I copy them to a new period, *then* all crops get the same prices from the new start date, and I can change single prices before saving.
2. *Given* the copy, *when* I save, *then* the no-overlap rule holds.

### US-PR-07 Manage the delivery fee

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-08, F-PR-09, F-MO-03 · **Depends on:** US-VE-01, US-MO-01

As the **head gardener**,
I want to **mark the delivery fee on the day we drive produce to a customer, and change the fee amount**,
so that **deliveries are invoiced correctly without having to remember them at the end of the month**.

**Acceptance criteria**

1. *Given* a delivery fee amount in the organisation settings, *when* I change it from a date, *then* deliveries from that date use the new amount, and earlier deliveries keep the old one, also when their fee is set later.
2. *Given* I am `GARDENER` in Vejning, *then* the page header has a switch "Leveret af gartner" for each customer with "Kan få leveringsgebyr" turned on, marked with the customer's name. *When* I turn it on, *then* the delivery fee for that customer and today is set, and it appears on the customer's monthly statement. The switch can be set before the first and after the last weighing of the day.
3. *Given* I am `ADMIN` and open the monthly statement for a customer with "Kan få leveringsgebyr" turned on, *then* I see under the customer each day of the month with at least one weighing for the customer (a delivery), each with a checkbox for the delivery fee, ticked when the fee was set in Vejning. *When* I tick a day, *then* the fee appears on that customer's monthly statement, so a forgotten day can be fixed afterwards.
4. *Given* a day with the delivery fee set, *when* I untick it on the statement or turn the switch off in Vejning, *then* the fee disappears from the statement.
5. The fee is per delivery.
6. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to change the delivery fee amount through the API, *then* the request is rejected (403). *Given* I am `KITCHEN`, *when* I try to set or remove the fee for a day, *then* the request is rejected (403). *Given* I am `GARDENER` without `ADMIN`, *when* I try to set or remove the fee for a day other than today or yesterday, *then* the request is rejected (403). `ADMIN` can set or remove the fee for any day. The day of a change made in Vejning is the day it was made on the device, also when it is sent later from the offline queue (US-OF-05). *Given* a customer in another organisation, *when* I set or remove the fee for one of its days, *then* the request answers 404, and the other organisation's fee amount is never returned (US-AU-04).
7. *Given* a day with the delivery fee ticked, *when* every weighing for the customer on that day is deleted, *then* the fee no longer counts on the statement.
8. *Given* I am `ADMIN`, *when* I create or edit a customer, *then* I can turn on "Kan få leveringsgebyr". *Given* it is off, *then* Vejning shows no switch for the customer, the monthly statement shows no delivery days and no delivery fee for the customer, and the API rejects setting the fee for it. The amount stays in the organisation settings.

### US-PR-08 Browse prices week by week

**Area:** Prices · **Priority:** Should · **Requirements:** F-PR-01 · **Depends on:** US-PR-01

As the **head gardener (admin)**,
I want to **browse the prices week by week**,
so that **I can check the prices I have set for a later week**.

**Acceptance criteria**

1. *Given* a price that starts in a later week, *when* I go to that week on Priser, *then* I see the prices that apply that week for all crops.

### US-VE-01 Register a weighing with container tare

**Area:** Weighing · **Priority:** Must · **Requirements:** F-VE-01, F-VE-02, F-VE-03, F-VE-06, BR-01, BR-02, BR-04, BR-05

As a **gardener** in the barn,
I want to **register the gross weight of harvested produce in one or more known containers**,
so that **the net weight per customer is recorded correctly without calculating the tare by hand**.

**Acceptance criteria**

1. *Given* a container "Deli tub" with a tare of 130 g, *when* I register crop "Spinach", customer "Restaurant A", 3 × "Deli tub" and a gross weight of 1,390 g, *then* the weighing is saved with a net weight of 1,000 g.
2. *Given* I choose no container, *when* I enter a gross weight of 500 g, *then* the net weight is 500 g.
3. *Given* 3 × "Deli tub" (390 g tare), *when* I enter a gross weight of 390 g or less, *then* the weighing is not saved, and I see that the net weight must be above 0 g.
4. *Given* "Spinach" has a valid price for "Restaurant A" on the weighing date, *when* the weighing is saved, *then* it gets that price per kg, and the amount is net weight × price.
5. *Given* "Spinach" has no valid price on the weighing date, *when* the weighing is saved, *then* it is saved and marked "missing price".
6. *Given* no harvest plan or order exists, *when* I register a weighing, *then* it is saved as a direct registration (e.g. surplus for the farm shop).
7. *Given* I am on a phone or an iPad, *when* I enter the weight, *then* a numeric keyboard opens, and the buttons are large enough to hit with gloves on.
8. *Given* I am `KITCHEN`, *when* I try to register a weighing through the API, *then* the request is rejected (403).
9. *Given* a crop, customer or container in another organisation, *when* I register a weighing with it, *then* the request answers 404. *Given* weighings in another organisation, *when* I list weighings, *then* they are never returned (US-AU-04).
10. *Given* a weighing saved with 3 × "Deli tub" at 130 g each, *when* the tare of "Deli tub" is later changed to 150 g, *then* the weighing keeps the tare it used, and its net weight does not change (was US-MD-03 AC4).
11. *Given* a weighing saved with the price per kg that was valid on its date, *when* the price is later changed, *then* the weighing keeps its price. Only a weighing marked "missing price" gets a price that is created later for its date (US-VE-03).

### US-VE-02 Edit or delete a weighing with history

**Area:** Weighing · **Priority:** Must · **Requirements:** F-VE-05, BR-10

As a **gardener**,
I want to **correct or remove a weighing I registered wrongly**,
so that **mistakes are fixed without losing the history the organic inspection relies on**.

**Acceptance criteria**

1. *Given* a weighing, *when* I change crop, customer, container or weight, *then* the new values are saved, and the old values are kept with who changed them and when.
2. *Given* a weighing, *when* I delete it, *then* it no longer counts in totals, but it is kept as deleted with who and when.
3. *Given* a weighing, *when* I open its history, *then* I see every change in order.
4. *Given* I delete by mistake, *when* I undo right after, *then* the weighing is restored.
5. *Given* I am `KITCHEN`, *when* I try to change or delete a weighing through the API, *then* the request is rejected (403). *Given* a weighing in another organisation, *when* I change it, delete it or open its history by id, *then* the request answers 404 (US-AU-04).

### US-VE-03 Resolve weighings without a price

**Area:** Weighing · **Priority:** Must · **Requirements:** BR-05, F-IM-03 · **Depends on:** US-PR-01, US-VE-01

As the **head gardener (admin)**,
I want to **see all weighings that have no valid price and fix them where they are shown**,
so that **nothing is invoiced as 0 kr. by mistake**.

**Acceptance criteria**

1. *Given* weighings marked "missing price", *when* I open the list of missing prices, *then* they are grouped by crop, because one price covers all the crop's weighings from a week, and I see customer, date and net weight for each weighing.
2. *Given* I am `ADMIN` and a weighing shown with "Mangler pris", *when* I set the price per kg and "Gælder fra" in place, with the weighing's week filled in, *then* a price is created from that week, the crop's weighings without a price from that week get it, and they leave the list. If the crop has a later price, the new one ends the day before it. I am not sent to another page.
3. *Given* a weighing that is free on purpose (e.g. a sample), *when* I mark it "free" where it is shown, *then* it counts as 0 kr. and leaves the list.
4. *Given* weighings with missing price in a month, *when* I open that month's statement, *then* I see a warning.
5. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *then* "Mangler pris" is shown without the price action, and setting a price or marking a weighing free through the API is rejected (403). *Given* a weighing in another organisation, *when* I mark it free by id, *then* the request answers 404 (US-AU-04).

### US-VE-04 Weigh what was harvested today

**Area:** Weighing · **Priority:** Must · **Requirements:** F-VE-04, F-VE-07 · **Depends on:** US-DH-01

As a **gardener** in the barn,
I want to **see only what has been harvested today and not yet weighed**,
so that **I do not have to cross-check lists or forget anything**.

**Acceptance criteria**

1. *Given* items marked harvested in today's harvest, *when* I open weighing, *then* I see them per customer with customer and crop filled in.
2. *Given* a harvested item ordered as 3 crates, *when* I weigh 2 crates, *then* it stays on the list as partly weighed.
3. *Given* harvested items not weighed, *when* I leave the weighing view, *then* I see a warning.
4. Weighed and not weighed are clearly separated by grouping (weighed items move to "Vejet i dag") and by colour, not only by text.

### US-VE-05 Admin registers a weighing on any day

**Area:** Weighing · **Priority:** Should · **Requirements:** F-VE-05, BR-10 · **Depends on:** US-VE-01, US-VE-02

As an **admin**,
I want to **register a weighing on any day**,
so that **a weighing that was forgotten, or waited too long on a device, is in the harvest record on the day it was made**.

Today the API accepts a new weighing only for today and yesterday, or up to 14 days back from the device's offline queue (US-OF-02 AC11). A weighing older than 14 days stays on the device under "Skal rettes" and cannot be saved on its own day by anyone. This story solves that: the administrator registers it from the figures shown there.

**Acceptance criteria**

1. *Given* I am `ADMIN`, *when* I register a weighing on an earlier day with crop, customer, container, number and gross weight, *then* it is saved on that day and counts in the overview, the monthly statement and the harvest record for that day.
2. *Given* a weighing I registered on an earlier day, *when* I open its history, *then* I see who registered it and when, and the day it is for.
3. *Given* the crop has a valid price on that day, *when* I save, *then* the weighing gets that price. *Given* it has none, *then* it is marked "Mangler pris".
4. *Given* a day in the future, *when* I save, *then* it is rejected.
5. *Given* I am `GARDENER` without `ADMIN`, or `KITCHEN`, *when* I try to register a weighing on an earlier day than the gardener's rule allows through the API, *then* the request is rejected.

### US-OV-01 Totals per period and customer

**Area:** Overview · **Priority:** Must · **Requirements:** F-OV-01, F-OV-05, BR-07 · **Depends on:** US-VE-03

As the **head gardener (admin)**,
I want to **see harvested kg and kr. per week, month, year or a chosen period, per customer**,
so that **I have an overview the spreadsheet cannot give me today**.

**Acceptance criteria**

1. *Given* weighings in March, *when* I choose "March", *then* I see kg and kr. per customer and in total.
2. *Given* a week that spans two months, *when* I view the months, *then* each weighing is counted in the month of its date.
3. *Given* any start and end date, *when* I choose them, *then* totals are calculated for exactly that period.
4. *Given* the farm shop, *then* its sales are shown separately from the restaurants.
5. *Given* the imported 2026 data, *when* I view the year, *then* the totals match the reconciliation figures (US-IM-01).
6. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request totals through the API, *then* the request is rejected (403) (US-AU-04).
7. *Given* weighings with missing price in the chosen period, *then* the overview shows them with "Mangler pris", and I can set the price or mark them free there (US-VE-03).

### US-OV-02 Totals per crop with filter and search

**Area:** Overview · **Priority:** Must · **Requirements:** F-OV-02

As the **head gardener (admin)**,
I want to **see totals per crop and filter by category or search for a crop**,
so that **I can see quickly what a single crop has given**.

**Acceptance criteria**

1. *Given* a period, *when* I view per crop, *then* I see kg and kr. per crop and customer.
2. *Given* the category "Cabbages", *when* I filter, *then* only cabbages are shown.
3. *Given* I type "spin", *when* I search, *then* matching crops are shown.
4. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request totals per crop through the API, *then* the request is rejected (403) (US-AU-04).
5. The farm's organic certification number is shown on the page (US-MD-05).

### US-OV-03 Compare harvest plan with harvest record

**Area:** Overview · **Priority:** Should · **Requirements:** F-OV-03 · **Depends on:** US-HL-02

As the **head gardener (admin)**,
I want to **compare what the harvest plan said with what was actually weighed**,
so that **I can plan better next week**.

**Acceptance criteria**

1. *Given* a week with a harvest plan and weighings, *when* I open the comparison, *then* I see planned and weighed quantity per crop side by side.
2. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request the comparison through the API, *then* the request is rejected (403) (US-AU-04).

### US-OV-04 Edit a weighing from the overview

**Area:** Overview · **Priority:** Could · **Requirements:** F-OV-04 · **Depends on:** US-VE-02

As the **head gardener (admin)**,
I want to **tap a number in the overview and correct the weighings behind it**,
so that **I can fix mistakes where I find them**.

**Acceptance criteria**

1. *Given* a total in the overview, *when* I tap it, *then* I see the weighings behind it and can edit them as in US-VE-02.
2. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request the weighings behind a total through the API, *then* the request is rejected (403) (US-AU-04).

### US-OV-05 Harvest record for the organic inspection

**Area:** Overview · **Priority:** Must · **Requirements:** F-OV-06, F-GD-07, BR-10 · **Depends on:** US-OV-02, US-VE-02

As the **head gardener (admin)**,
I want **a harvest record for a chosen period that I can hand to the organic inspection**,
so that **the documentation is at least as good as the spreadsheet's**.

**Acceptance criteria**

1. *Given* a period, *when* I open the harvest record for the organic inspection, *then* I see, per week and customer, the net weight per crop and day, with the farm's name, the organic certification number, the period and the date it was made.
2. *Given* the harvest record, *when* I print it from the browser, *then* it fits A4 and can be saved as PDF.
3. The totals match US-OV-01 and US-OV-02 for the same period, and deleted weighings do not count.
4. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request the harvest record through the API, *then* the request is rejected (403). Data from another organisation is never included (US-AU-04).

**Note:** Each week and customer starts a new page on paper. A week with too many crops for one page is split over several, each with the farm, the customer, the week and the days at the top, and with the week's total on the last one only (#177).

**Note:** Whether the content is enough for the organic inspection is still open, to be confirmed with the farm and the inspection. Data is kept for at least five years, which is confirmed in the authority's guidance on organic farming (Vejledning om økologisk jordbrugsproduktion, 2025, chapter 8).

### US-MO-01 Monthly statement per customer

**Area:** Monthly statement · **Priority:** Must · **Requirements:** F-MO-01, F-MO-02, BR-06, BR-07 · **Depends on:** US-VE-03

As the **head gardener (admin)**,
I want **a monthly statement per customer with kg and kr. per crop**,
so that **the bookkeeper gets a correct basis for the monthly invoice**.

**Acceptance criteria**

1. *Given* weighings for "Restaurant B" in March, *when* I open the March statement for "Restaurant B", *then* I see one line per crop and price with kg, price per kg and amount, and a total.
2. *Given* a customer marked "not invoiced", *then* it is shown in the customer selector, greyed out with "faktureres ikke", and has no statement.
3. *Given* a crop with two prices in the month, *then* it is shown as two lines.
4. *Given* rounding, *then* amounts are rounded to øre as decided in BR-06, and the lines add up to the total.
5. *Given* weighings with missing price in the month, *then* the statement shows a warning and the weighings with "Mangler pris", and I can set the price or mark them free there (US-VE-03).
6. The organic certification number is shown on the statement (US-MD-05).
7. Delivery fees set in Vejning are shown as lines on the statement, and the admin can tick or untick the fee per day with weighings on this page (US-PR-07).
8. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I request a monthly statement through the API, *then* the request is rejected (403) (US-AU-04).

### US-MO-02 Export the monthly statement

**Area:** Monthly statement · **Priority:** Should · **Requirements:** F-MO-04

As the **head gardener (admin)**,
I want to **export the monthly statement**,
so that **I can send it to the bookkeeper**.

**Acceptance criteria**

1. *Given* a monthly statement, *when* I export it, *then* I get a file in the format the bookkeeper uses (to be confirmed: PDF, Excel or CSV).
2. The export contains the same lines and totals as the screen.
3. *Given* a monthly statement, *when* I print it or save it as PDF, *then* I get a plain A4 document without the app's menus and buttons, like the harvest record (US-OV-05).
4. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I export a monthly statement through the API, *then* the request is rejected (403) (US-AU-04).

**Notes**

- The print and PDF criterion does not depend on the bookkeeper's format and can be built first.

### US-MO-03 Send an invoice from the system

**Area:** Monthly statement · **Priority:** Could · **Requirements:** F-MO-05 · **Depends on:** US-MO-02

As the **head gardener (admin)**,
I want to **create and send the invoice directly from the system**,
so that **the bookkeeper has less manual work**.

**Acceptance criteria**

1. Defined after the bookkeeper's format and accounting program are known.
2. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I try to create or send an invoice through the API, *then* the request is rejected (403) (US-AU-04).

### US-MO-04 Register lines without a weighing

**Area:** Monthly statement · **Priority:** Should · **Requirements:** F-MO-06 · **Depends on:** US-MO-01, US-VE-01

As a **gardener**,
I want to **note things that are not weighed, such as flowers, on the day in Vejning**,
so that **everything the customer is invoiced for is on the monthly statement without having to remember it at the end of the month**.

**Acceptance criteria**

1. *Given* I am `GARDENER` in Vejning on 12 March, *when* I add a line without weighing for "Restaurant B" with the text "Bucket of flowers", quantity 3 and 200 kr. per piece, *then* it is saved with the date 12 March, it is shown on the March statement for "Restaurant B" with the amount 600 kr., and the statement's total includes it.
2. *Given* I am `ADMIN` and the March statement for "Restaurant B", *when* I add a forgotten line with a date in March, *then* it is shown on the statement and counts in the total like a line from Vejning.
3. *Given* lines without weighing on a statement, *then* each line shows whether it was registered in Vejning or added on the statement.
4. *Given* a customer marked "not invoiced", *then* it cannot be chosen for a line without weighing, and the API rejects such a line.
5. *Given* a line without weighing, *when* I change or remove it, *then* the statement shows the change, and a removed line no longer counts in the total.
6. A line without weighing counts in kr. only, not in kg.
7. *Given* a missing text, a quantity below 1 or a negative price per piece, *when* I save, *then* the line is rejected with a clear message.
8. *Given* I am `KITCHEN`, *when* I try to add, change or remove a line without weighing through the API, *then* the request is rejected (403). *Given* I am `GARDENER` without `ADMIN`, *then* I can add lines dated today or yesterday and change or remove lines from Vejning dated today or yesterday, and other requests are rejected (403). `ADMIN` can add, change and remove any line. The date of a line from Vejning is the day it was registered on the device, also when it is sent later from the offline queue (US-OF-05). *Given* a customer or a line in another organisation, *when* I add a line for it or change or remove it by id, *then* the request answers 404, and lines from another organisation are never returned (US-AU-04).

### US-MO-05 Keep a sent monthly statement as a locked version

**Area:** Monthly statement · **Priority:** Could · **Requirements:** D4 and "Statement versions" in `docs/design/data-model.md` · **Depends on:** US-MO-01 · **Related:** US-MO-02, US-MO-03

As the **head gardener (admin)**,
I want **a monthly statement to be saved as a locked version when it is sent**,
so that **I can always see what the customer was invoiced for, also when something in the month is corrected later**.

**Acceptance criteria**

1. *Given* a month that has not been sent, *when* I open the statement, *then* it is a draft, calculated when it is shown.
2. *Given* a draft, *when* I mark it as sent, *then* its lines, totals and the organic certification number are saved as version 1, with who sent it and when.
3. *Given* a sent version, *when* a weighing, a line without a weighing, a delivery fee, the fee amount or a crop's name changes, *then* the version still shows the lines and totals it was sent with.
4. *Given* a sent month where a weighing, a line without a weighing or a delivery fee has changed, *when* I open the statement, *then* I can see that it differs from the latest version, and I can create a new version.
5. *Given* two versions of the same month, *when* I compare them, *then* I see which lines and totals differ.
6. *Given* a sent version, *then* it cannot be changed or deleted, neither in the app nor through the API.
7. *Given* I am `KITCHEN`, or `GARDENER` without `ADMIN`, *when* I send a statement or request a version through the API, *then* the request is rejected (403). A version in another organisation is not found (404) (US-AU-04).

**To be decided before work starts**

- What counts as sending: a button after the export (US-MO-02), or the invoice being sent (US-MO-03).
- Whether a statement can be sent while weighings in the month have no price.

**Notes**

- The planned tables are `monthly_statement` and `statement_line` in `docs/design/data-model.md`. They are not built.
- An export (US-MO-02) of a sent month should use the saved version, and an invoice (US-MO-03) should be based on one.

### US-IM-01 Import the 2026 spreadsheet data

**Area:** Import · **Priority:** Must · **Requirements:** F-IM-01, F-IM-02, F-IM-03

As the **farm**,
I want **this year's data from the spreadsheet in the app**,
so that **we can evaluate the MVP with our own numbers**.

**Acceptance criteria**

1. *Given* the spreadsheet file (kept outside the repository), *when* the import runs, *then* crops, categories, customers, prices and weighings are created.
2. *Given* the import, *when* it is done, *then* total kg and kr. per customer and in total match the reconciliation figures kept outside the repository.
3. *Given* weighings without a price in the spreadsheet, *then* they are imported and marked "missing price", not 0 kr.
4. *Given* week sheets with an inserted column or row, *then* the import handles them correctly.
5. *Given* the import runs twice, *then* no duplicates are created.
6. The spreadsheet and imported data are never committed. Tests use a fictional sample file.

### US-HL-01 Create the week's harvest plan from last week

**Area:** Harvest plan · **Priority:** Must · **Requirements:** F-HL-01

As the **gardener responsible for harvest this week**,
I want to **start the week's harvest plan as a copy of last week's**,
so that **I only change what is different**.

**Acceptance criteria**

1. *Given* a harvest plan for week 30, *when* I create week 31, *then* it contains the same crops, statuses and quantities, and I can edit them.
2. *Given* no plan for last week, *when* I create a plan, *then* it starts empty.
3. *Given* a past week, *when* I open it, *then* it is read-only: a banner says the week is closed, status, container and quantity are shown as text, and there is neither a copy nor a confirm button.
4. *Given* I am `KITCHEN`, *when* I try to create or change a harvest plan through the API, *then* the request is rejected (403). *Given* a harvest plan in another organisation, *when* I list harvest plans or open it by id, *then* it is not in the list, and the request answers 404 (US-AU-04).
5. *Given* a week without a plan, *when* I open it, *then* "Kopiér forrige uge" is offered. *Given* a week that has a plan, *then* it is not offered.
6. The farm's organic certification number is shown on the page (US-MD-05).

### US-HL-02 Set status and quantity per crop

**Area:** Harvest plan · **Priority:** Must · **Requirements:** F-HL-02, F-HL-03

As the **gardener responsible for harvest**,
I want to **set status and available quantity for each crop**,
so that **the kitchens know what they can order**.

**Acceptance criteria**

1. *Given* a crop, *when* I set status "New", "In season", "Last time", "Pause" or "Finished", *then* it is saved and shown with a clear colour.
2. *Given* status "Finished", *then* the crop stays visible on the list for that week.
3. *Given* status "New", "In season" or "Last time", *then* kitchens can order the crop. *Given* "Pause" or "Finished", *then* they cannot.
4. *Given* a crop, *when* I set the quantity as number × container, *then* only the containers linked to the crop can be chosen.
5. *Given* I am `KITCHEN`, *when* I try to change the status, quantity or note of a harvest plan item through the API, *then* the request is rejected (403). *Given* a harvest plan item in another organisation, *when* I change it by id, *then* the request answers 404 (US-AU-04).
6. *Given* a crop on the plan, *when* I write a note to the kitchens, *then* it is saved, and the kitchens see it on the order page (US-BE-01).
7. *Given* a harvest plan for an open week, *when* I add a crop that is not archived and not already on the plan, *then* it appears on the list with the status and quantity I choose. *When* I remove a crop from the plan, *then* it disappears from the list and is kept as deleted with who and when (BR-10). `KITCHEN` cannot add or remove crops (403).
8. *Given* a closed week, *when* I add, change or remove a crop through the API, *then* the request is rejected (409), and the page shows the lock banner without edit controls.

**Notes**

- Decided 2026-12-23 (#175): only what the gardener changed on a crop is saved. The status, the quantity (number and container together) and the note are kept apart, so two gardeners with the same crop open do not overwrite each other's changes. If both change the same one, the last change stands. An empty note removes the note. A quantity can be replaced but not removed: a crop that is not harvested is set to "Pause" or "Finished".

### US-HL-03 Walk the field by category on a phone

**Area:** Harvest plan · **Priority:** Must · **Requirements:** F-HL-04, F-HL-08

As the **gardener responsible for harvest**,
I want to **filter the harvest plan by category on my phone**,
so that **I can walk one section of the field at a time**.

**Acceptance criteria**

1. *Given* the plan on a phone, *when* I choose "Salads and leaves", *then* only those crops are shown, and I can edit them without zooming.
2. *Given* I switch category, *then* changes I have made are already saved.

### US-HL-04 Change status and quantity for several crops at once

**Area:** Harvest plan · **Priority:** Should · **Requirements:** F-HL-05 · **Depends on:** US-HL-07

As the **gardener responsible for harvest**,
I want to **select several crops and change their status in one go**,
so that **I save time at the start and end of a season**.

**Acceptance criteria**

1. *Given* five selected crops, *when* I set "pause", *then* all five get the status.
2. *Given* several selected crops, *when* I set a container and quantity, *then* all of them get it, and a crop that cannot use the container is listed and not changed.

**Notes**

- Decided 2026-12-22: a status or a quantity is set at a time. Only what was chosen is changed: a status leaves the quantity and the note as they are, and a quantity leaves the status and the note. The note is not offered for several crops, because it would overwrite the notes they have.
- A crop can use a container that is linked to it, or the one it already has on the plan, as when one crop is changed (US-HL-02). The crops that cannot are named before and after saving. If none of them can, nothing can be saved.
- Any other error changes nothing for any crop. If one has been removed from the plan meanwhile, it is named, and the others are still chosen.
- Orders follow the same rule as when one crop is changed: they stand and are still harvested, and the change is not blocked. Before saving, the gardener sees which of the chosen crops are ordered. If that cannot be read, the page says so, and the crops can still be saved.

### US-HL-05 Reserve a crop for one customer

**Area:** Harvest plan · **Priority:** Should · **Requirements:** F-HL-06

As the **gardener responsible for harvest**,
I want to **mark that a crop can only go to one customer**,
so that **small amounts of new crops go to the right kitchen**.

**Acceptance criteria**

1. *Given* a crop reserved for "Restaurant A", *when* "Restaurant B" opens the plan, *then* the crop is shown as not available to them.

### US-HL-06 Confirm the harvest plan

**Area:** Harvest plan · **Priority:** Should · **Requirements:** F-HL-07

As the **gardener responsible for harvest**,
I want to **confirm when the week's harvest plan is ready**,
so that **the kitchens know they can order**.

**Acceptance criteria**

1. *Given* a plan, *when* I press confirm, *then* it is marked confirmed with time, and I see a confirmation.
2. *Given* a confirmed plan, *when* I change it during the week, *then* the change is saved, and the plan goes back to "not confirmed" until I confirm it again. The kitchens see the time of the latest confirmation.

### US-HL-07 Add several crops to the harvest plan at once

**Area:** Harvest plan · **Priority:** Should · **Requirements:** F-HL-05 · **Depends on:** US-HL-02

As the **gardener responsible for harvest**,
I want to **pick several crops and add them to the harvest plan together**,
so that **I can make the week's plan faster**.

**Acceptance criteria**

1. *Given* I add crops, *then* they are grouped by category, and each category can be collapsed.
2. *Given* I tap a crop, *then* it is marked as chosen, and tapping it again removes it.
3. *Given* chosen crops, *then* I see them in an overview before I add them.
4. *Given* five chosen crops, *when* I add them, *then* all five are on the plan, or none if saving fails.

**Notes**

- US-HL-04 uses the same selection to set status, container and quantity for several crops.
- Decided 2026-12-22: an added crop gets status "New" and no quantity, also when it is added alone or has only one container. Kitchens can order it as soon as it is saved, so they never see a quantity the gardener has not set. The gardener sets it on the plan afterwards (US-HL-02 AC7).

### US-BE-01 Kitchen orders from the harvest plan

**Area:** Orders · **Priority:** Must · **Requirements:** F-BE-01, F-BE-02, F-BE-03 · **Depends on:** US-HL-02, US-MD-02, US-MD-03, US-VE-01

As a **kitchen**,
I want to **order for each day of the week on one page that shows what I can order**,
so that **ordering works as today, but simpler**.

**Acceptance criteria**

1. *Given* the week's plan, *when* I open the order page as `KITCHEN` on an iPad, *then* I see a week grid as in the spreadsheet: the crops I can order as rows with status and price per kg (US-PR-02), and the days of the week as columns. Each cell shows my own order and the other kitchen's order for that crop and day, so I can see what the other kitchen has taken.
2. *Given* the order page, *when* I choose a day, a crop and a quantity as number × container and save, *then* the order line is stored for my customer and shown in the cell for that crop and day.
3. *Given* I order more than the plan says, *when* I save, *then* it is allowed, marked as above the plan, and I can add a note about the agreement.
4. Only the containers linked to the crop can be chosen, e.g. "Crate" and "Half crate".
5. *Given* a `KITCHEN` user linked to a customer, *when* they order, *then* their orders are made for that customer.
6. *Given* I am `KITCHEN` linked to a customer, *when* I try to create or change an order for another customer through the API, *then* the request is rejected (403), also when the customer is in another organisation. *Given* a harvest plan in another organisation, *when* I order against it, *then* the request answers 404, and orders from another organisation are never returned (US-AU-04).
7. *Given* a `KITCHEN` user who is not linked to a customer, *when* they log in, *then* they see "Du er ikke knyttet til et køkken. Kontakt en administrator." and cannot order, and the API rejects their order requests (403).
8. *Given* an order line, *when* I write a note, *then* it is saved, and the gardener sees it in today's harvest (US-DH-01).
9. The page shows no total price for the order, because prices are per kg and the weighing is what is invoiced (US-DH-01 AC4). At the bottom it shows "Leveret indtil nu" in kr. excluding VAT, calculated from the week's weighings for my customer.
10. Each crop shows its containers and how much is left to order in the week compared with the plan, for both kitchens together, e.g. "½ af 8 tilbage" (half a crate left of the 8 planned). The planned quantity is not shown on its own.
11. *Given* a cell, *when* I order 2 × "Crate" and 1 × "Half crate", or two lines with the same container and each its own note, *then* both lines are stored and shown in the cell.
12. *Given* a plan of 4 × "Crate" and the container "Half crate" set to count as ½ "Crate", *when* the kitchens have ordered 2 × "Crate" and 1 × "Half crate", *then* 1½ "Crate" is left. An order line in a container that does not count as the plan's container is not subtracted.
13. *Given* a phone, *when* I open the order page, *then* it shows one day at a time with the same information as a column of the week grid.
14. *Given* I am `ADMIN`, *when* I edit a container, *then* I can set that it counts as a fraction of another container, e.g. "Half crate" as ½ "Crate".
15. *Given* a `KITCHEN` user linked to an archived customer, *when* they log in, *then* they see the same message as in AC7 and cannot order, and the API rejects their order requests (403). Their earlier orders are kept.

### US-BE-02 Kitchens see each other's orders

**Area:** Orders · **Priority:** Must · **Requirements:** F-BE-04, BR-09 · **Depends on:** US-BE-01

As a **kitchen**,
I want to **see what the other kitchen has ordered**,
so that **I can put my orders on days when the gardeners are not too busy**.

**Acceptance criteria**

1. *Given* orders from both restaurants, *when* I open the week, *then* the other kitchen's lines are clearly marked with its customer and cannot be edited.
2. *Given* the other kitchen's order, *when* I try to change it, *then* it is not possible, and the API rejects it (403).
3. At the top of each day, the number of things to harvest for both kitchens together is shown, e.g. "8 at høste", so I can see how busy the day is without counting. The number is the crops per kitchen that day: several containers of the same crop for the same kitchen count as one. *Given* "Restaurant A" orders 2 × "Crate" and 1 × "Half crate" of "Spinach" and "Restaurant B" orders 1 × "Crate" of "Spinach" on Tuesday, *then* "Spinach" counts as 2 on Tuesday. A day with 10 or more is marked as busy, and a bar shows the number and is full at 30.

### US-BE-03 Gardener registers an order for a kitchen

**Area:** Orders · **Priority:** Could · **Requirements:** F-BE-05 · **Depends on:** US-BE-01

As a **gardener**,
I want to **register or change an order on behalf of a kitchen**,
so that **orders agreed by phone or chat get into the system**.

**Acceptance criteria**

1. *Given* I am `GARDENER`, *when* I add an order for "Restaurant A", *then* it is saved for that customer and marked as entered by me.

### US-DH-01 Mark today's harvest per customer

**Area:** Today's harvest · **Priority:** Must · **Requirements:** F-DH-01, F-DH-02, F-DH-03 · **Depends on:** US-BE-01

As a **gardener** in the field,
I want to **see today's orders per customer and tick off what I have harvested**,
so that **I know what is missing and what is ready for weighing**.

**Acceptance criteria**

1. *Given* orders for today, *when* I open today's harvest on my phone, *then* I see them grouped by customer.
2. *Given* an item, *when* I mark it harvested, *then* it changes status clearly and moves to weighing (US-VE-04).
3. *Given* I marked by mistake, *when* I tap again, *then* it goes back to not harvested.
4. *Given* what was actually harvested differs from the order, *then* the weighing is what counts for invoicing.

### US-OF-01 Never lose an entry on a flaky connection

**Area:** Offline · **Priority:** Must · **Requirements:** NFR Reliability

As a **gardener** in the barn,
I want **to know whether what I entered was saved**,
so that **nothing is lost when the mobile connection drops**.

**Acceptance criteria**

1. *Given* the connection drops while I save a weighing, *then* I see that it was not saved, and my input stays in the form.
2. *Given* the connection returns, *when* I press save again, *then* it is saved once, not twice.
3. *Given* a saved entry, *then* I see a short confirmation.

### US-OF-02 Queue weighings and harvest marks offline

**Area:** Offline · **Priority:** Should · **Requirements:** NFR Reliability · **Depends on:** US-OF-01, US-DH-01, US-PR-07, US-MO-04

As a **gardener** in the barn and the field,
I want to **keep registering weighings and marking today's harvest without a connection**,
so that **I do not have to wait for the network**.

**Acceptance criteria**

1. *Given* no connection, *when* I register a weighing, *then* it is stored on the device and shown as "waiting".
2. *Given* the connection returns, *then* waiting weighings are sent automatically, and each is saved once.
3. *Given* a waiting weighing is rejected by the server, *then* I see why and can correct it.
4. *Given* my session expires while weighings are waiting, *when* I log in again, *then* they are still sent.
5. Moved to US-OF-05 AC1.
6. Moved to US-OF-05 AC2.
7. Moved to US-OF-05 AC3.
8. Moved to US-OF-05 AC4.
9. *Given* no connection, *when* I weigh several lines one after another, *then* each is shown as "Venter".
10. *Given* no connection, *then* the app shows that the device is offline and how many registrations are waiting (`SyncStatus` in the design system).
11. *Given* a weighing has waited past two midnights, *when* it is sent within 14 days, *then* it is not rejected because of its date. *Given* it is older than 14 days, *then* it stays on the device under «Skal rettes» with the reason (decided 2026-12-22). For the other registrations, see US-OF-05 AC5.
12. *Given* another gardener has already weighed the order line in full, *when* my waiting weighing on the line is sent, *then* it is not saved, so the harvest does not count twice. I see it under "Skal rettes" with "Linjen er allerede vejet færdig." and what is weighed that day, and I can delete it or save it as a weighing without an order.

### US-OF-03 Edit the harvest plan offline on a phone

**Area:** Offline · **Priority:** Could · **Requirements:** NFR Reliability · **Depends on:** US-OF-02, US-HL-02, US-HL-03

As the **gardener responsible for harvest**,
I want to **edit the harvest plan on my phone without a connection**,
so that **I can walk the whole field, also where there is no coverage**.

**Acceptance criteria**

1. *Given* I opened the week's plan while online, *when* the connection drops, *then* I can still see and edit it.
2. *Given* no connection, *when* I change status, quantity or note for a crop, *then* the change is stored on the device and shown as "waiting".
3. *Given* the connection returns, *then* waiting changes are sent automatically, and each is saved once.
4. *Given* a waiting change is rejected by the server (e.g. the week is closed), *then* I see why and can correct it.
5. *Given* my session expires while changes are waiting, *when* I log in again, *then* they are still sent.

### US-OF-04 Refresh the page's data from the app

**Area:** Offline · **Priority:** Should · **Requirements:** NFR Reliability · **Depends on:** US-OF-01

As a **user** (any role),
I want to **refresh the page's data from the app**,
so that **I see what others have changed without reloading the browser, also when the app is opened from the home screen**.

**Acceptance criteria**

1. *Given* another user changed something, *when* I tap refresh, *then* the page shows it.
2. *Given* I have typed something that is not saved, *when* I refresh, *then* it is not lost.
3. *Given* no connection, *when* I refresh, *then* I see that nothing was fetched, and the page keeps what it shows.

### US-OF-05 Queue harvest marks, unweighed lines and the delivery fee offline

**Area:** Offline · **Priority:** Should · **Requirements:** NFR Reliability · **Depends on:** US-OF-02, US-DH-01, US-PR-07, US-MO-04

As a **gardener** in the barn and the field,
I want to **mark today's harvest, add lines without a weighing and set the delivery fee without a connection**,
so that **I do not have to wait for the network**.

**Acceptance criteria**

1. *Given* no connection, *when* I mark an item in today's harvest as harvested or undo the mark, *then* it works, and the mark is shown as "waiting".
2. *Given* the connection returns, *then* waiting marks are sent automatically, and each is applied once.
3. *Given* no connection, *when* I add a line without weighing or turn the delivery fee switch on or off in Vejning, *then* it works, the entry is shown as "waiting", and it keeps the date it was registered on the device.
4. *Given* the connection returns, *then* waiting lines and switch changes are sent automatically like weighings and harvest marks, each is applied once with the date it was registered on the device, also when it is sent the next day, and AC3 and AC4 of US-OF-02 apply to them as well.
5. *Given* a harvest mark, a line without a weighing or a switch change has waited past two midnights, *when* it is sent within 14 days, *then* it is not rejected because of its date. *Given* it is older than 14 days, *then* it stays on the device under «Skal rettes» with the reason.

### US-FB-01 Report a bug or a wish from the app

**Area:** Feedback · **Priority:** Should · **Requirements:** NFR Supportability

> **Draft.** This story will be reassessed and refined before work starts (scope, who receives reports, and how they are notified).

As a **user** (any role),
I want **to report a bug or a wish from the app**,
so that **I do not have to call or write an email when something does not work as expected**.

**Acceptance criteria**

1. *Given* I am logged in, *then* I can open "Rapportér en fejl eller et ønske" from the menu on every page, on iPad and phone.
2. *Given* I choose bug or wish and write a text, *when* I send it, *then* I see a short confirmation, and my text is kept.
3. *Given* a report is sent, *then* it is stored with the page, my role, the app version, the device size and the time, without me typing them.
4. *Given* a report is stored, *then* the developer is notified (e.g. by email to an address from the configuration), and the report can be read by the developer.
5. *Given* there is no connection, *then* I see that the report was not sent, and my text stays in the form (as in US-OF-01).

**Notes**

- Reports must not create GitHub issues automatically: the repository is public, and the text can contain the farm's data.
- Reports belong to the organisation like all other data.

### US-ON-01 Know what to do first on an empty page

**Area:** Onboarding · **Priority:** Could · **Requirements:** NFR Usability

As a **new user**,
I want **each empty page to tell me what to do first**,
so that **I can start without a guide**.

**Acceptance criteria**

1. *Given* a page has no data yet (e.g. no crops, prices or customers, or no weighings today), *then* it shows one short line about what to do and a button to do it, if my role may.
2. *Given* my role may not do it, *then* the line says who can.
3. *Given* an empty page, *then* its texts follow `docs/design/ui-text.md`.
