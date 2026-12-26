# Data model

Status: agreed 2026-12-05, updated 2026-12-09 to match the design prototype (containers as the only unit of quantity, derived deliveries) and with the crop rules from US-MD-01, and 2026-12-10 with the customer rules from US-MD-02, the season rules from US-MD-04, design rounds 3 and 4 (container fractions, delivery fee per customer, customer tag, manual statement lines) and the price periods from US-PR-01, and with the head gardener's answers (delivery fee and lines without a weighing in Vejning, seasons across the new year, retention), and 2026-12-15 with the weighing source and the rounding from US-IM-01, and with weighing against an order line and closing a line from US-VE-04, and with resolving missing prices from US-VE-03, and with the customer tag colours from US-MD-07, and 2026-12-16 with customer prices from US-PR-03 and the kitchen's prices from US-PR-02, and with correcting and deleting a weighing with its history from US-VE-02, and 2026-12-17 with the draft monthly statement from US-MO-01 and the delivery fee from US-PR-07, and 2026-12-18 with the key that saves a weighing once from US-OF-01, and with lines without a weighing from US-MO-04, and with a new price period from US-PR-06, and 2026-12-26 compared with the database as migrations V1 to V23 build it. Implements ADR-0004 (PostgreSQL) and ADR-0005 (organisations, plant families, seasons). Names follow the domain glossary in `CLAUDE.md`.

**Planned** means decided, but without a migration: the database does not have it, and a rule marked planned does not work yet. The story and issue that will build it are named beside it.

## Design decisions

| # | Question | Decision |
| --- | --- | --- |
| D1 | How is "partly weighed" measured? | A weighing stores the number of containers. An order line of 3 crates is partly weighed when 2 crates are weighed. |
| D2 | One price for both kitchens | A default price per crop, with exceptions per customer. The customer price wins if it exists. A customer price may have a last week of its own, after which the default price applies again (decided 2026-12-16, US-PR-03). |
| D3 | Today's harvest | A status on the order line: harvested when and by whom. No separate table. |
| D4 | Monthly statement | A draft, calculated when it is shown, until it is sent. Planned (US-MO-05, #187): sending stores a snapshot, and a sent statement never changes. A correction creates a new version, so versions can be compared. |
| D5 | Quantity | Containers are the only unit of quantity. Quantities in the harvest plan and orders are number × container. There is no separate unit such as kg, piece or bunch. A weighing is always net grams. A crop is linked to the containers relevant to it. A half crate is a container of its own with its own tare. A container can count as a fraction of another container (D9). |
| D6 | Delivery | A customer and a date with at least one weighing for the customer. It is not stored. The gardener sets the delivery fee for a customer and the day in Vejning, and the admin can tick or untick it per day on the monthly statement. Setting it stores a `delivery_fee` row, and removing it marks the row deleted. |
| D7 | When are two crops the same? | Name and variety together are unique per organisation, regardless of letter case. A missing variety counts as empty. "Kale, Red Russian" is stored as name "Kale" and variety "Red Russian", so "Kale, Nero di Toscana" can exist next to it. Archived crops keep their name. |
| D8 | What must a crop have? | A name and a category. Plant family is optional, and so are the expected weeks, but the weeks come in pairs: both or neither. A crop can be saved without containers. The spreadsheet data has neither plant families nor containers, so the import (US-IM-01) must be able to create crops without them. |
| D9 | How is "left to order" counted across containers? | A container can point at another container with a fraction, e.g. "Half crate" counts as 1/2 "Crate". The fraction is stored exactly as numerator and denominator, so 3 × 1/3 "Crate" is exactly 1 "Crate" (decided 2026-12-13). What is left is the plan's quantity minus the week's order lines converted to the plan's container. A line in a container that cannot be converted is not subtracted (US-BE-01). |
| D10 | How is a harvested line weighed? | A weighing in Vejning can point at the order line it weighs and gets the line's crop, customer and day. What is weighed is the weighings' containers converted to the ordered container as in D9, so 2 × "Half crate" counts as 1 "Crate". A weighing without a container, or in a container that cannot be converted, counts no containers, but the line is partly weighed. The gardener can close a partly weighed line when less was harvested than ordered, and undo it (decided 2026-12-15, US-VE-04). A line weighed in full takes no new weighing (decided 2026-12-22, US-OF-02). |

## Rules the diagram cannot show

- **No overlapping prices:** exclusion constraints on `crop_price (organisation_id, crop_id, valid_period WITH &&)` and `customer_price (organisation_id, crop_id, customer_id, valid_period WITH &&)`. Requires the `btree_gist` extension.
- **Price periods:** `crop_price` stores `valid_from` and `valid_to` as plain dates, both included, so JPA maps them without an extra library. `valid_period` is a generated column, `daterange(valid_from, valid_to, '[]')`, and the exclusion constraint works on it (ADR-0004). A missing `valid_to` means the price is valid until a new one starts. A default price is set from Monday of an ISO week and runs until the next price of the crop starts. The price valid on that Monday ends the day before (US-PR-01 AC2). A second price from the same day overlaps and is rejected by the constraint with 409 (AC3). Correcting a price changes only the amount. Deleting a price gives its period to the price that ended the day before, so deleting undoes adding. `customer_price` has the same columns plus `customer_id` (US-PR-03).
- **New price period (US-PR-06):** `ADMIN` starts a new period from Monday of an ISO week with a price for each of several crops in one request. Each price is created by the same code as a single new default price, so the crop's price valid on that Monday ends the day before and `CropPriceCreated` is published for each. All prices are saved in one transaction or none: a crop that already has a price from the Monday (409) or a crop in another organisation (404) rolls back the whole period, and the same crop twice is rejected (400). The web app copies the prices valid the day before and sends only the changed ones and those that end the day before, so an unchanged price that continues keeps its period. Customer prices are not copied: a customer price without a last week continues by itself, and one with a last week was ended on purpose.
- **Customer price periods:** a chain per crop and customer, with the rules of the default price: from Monday of an ISO week, the customer's price valid on that Monday ends the day before, a second price from the same day is rejected with 409, and deleting a price gives its period to the customer's price that ended the day before. Unlike a default price, a customer price can be given a last week: it then ends on Sunday of that week, and the customer has the default price after it. A last week that reaches the customer's next price is an overlap (409). Without a last week, the price is valid until the customer's next price starts. A customer price may overlap the default price, which is the point. Archived customers cannot get a new price (409). `GARDENER` and `ADMIN` read customer prices, only `ADMIN` changes them, and `KITCHEN` is rejected on every endpoint, so one kitchen never sees another customer's price (US-PR-02 shows the kitchen its own price on the order page). The column `note` is planned (US-PR-04, #28). The order page gives the kitchen its own customer's price on each order day by the same rule as a weighing, `PriceLookupService.kitchenPrices`, which takes the customer from the logged-in kitchen user and never from the request (US-PR-02).
- **Price at weighing:** customer price for (crop, customer, date), else default price for (crop, date), else `price_status = MISSING`. The rule is written once, in `PriceLookupService.priceFor`. The price and tare used are copied onto the weighing, so later changes to prices or containers do not change old weighings (US-VE-01 AC10 and AC11). Exception: weighings with a missing price get the price when one is created for their date, from the list of missing prices or from the price list (BR-04, US-VE-03). A new customer price reaches only that customer's weighings of the crop on the days it covers. A new default price reaches every customer's weighings on the days it covers, except where the lookup gives the customer's own price on the weighing's day: such a weighing keeps «Mangler pris» until «Brug gældende pris» gives it the customer price. Correcting or deleting a price changes no weighing. The import of the spreadsheet's price history gives no weighing a price, so the imported totals still match the sheet.
- **Resolving a missing price:** `ADMIN` gives a weighing with `MISSING` a price by creating a price from its week, or the price already valid on its day (for an imported weighing where the sheet's row had no price but the crop had one), or marks it `FREE` on purpose, e.g. a sample. `FREE` has no price, counts as 0 kr. and can be undone back to `MISSING`. A weighing with `PRICED` is never made free (409). The price module announces a new default or customer price as an event that the weighing module listens to in the same transaction, because weighing already asks prices for the price on a day, and the packages must not depend on each other both ways (ADR-0009).
- **Net weight:** `gross_grams - container_count * tare_grams_each`, with `CHECK (net_grams > 0)`.
- **Amount:** net weight in kg × the weighing's price per kg, rounded to øre (half up) on each weighing. Totals and statement lines add up the rounded amounts, so a line always adds up to its weighings and the statement to its lines (BR-06, decided 2026-12-15).
- **Weighing against an order line:** `weighing.order_line_id` is set when the weighing is made on a harvested line in Vejning and null for a direct registration and for an imported weighing. Only a line that is harvested, not closed and for today or yesterday can be weighed (409 otherwise). The weighing gets the line's crop, customer and delivery date. A line with weighings cannot be marked not harvested (409). A closed line counts as weighed. Only a line with weighings can be closed, and closing is undone by reopening it (`closed_at` and `closed_by` cleared). What happens to the weighings when a kitchen changes or cancels a line after it is harvested is not decided: today the line's state is worked out again from the new quantity, and a weighing on a cancelled line stays and counts.
- **Weighing source:** `SCALE` for a weighing registered in Vejning, `SPREADSHEET` for one imported from the farm's spreadsheet (US-IM-01). An imported weighing is one day cell of a week sheet: no container, gross equal to net, and the price typed on its row, or `MISSING` if the row has none or 0. `UNIQUE (organisation_id, customer_id, crop_id, weighed_on) WHERE source = 'SPREADSHEET'`, so running the import again finds the weighing instead of creating another. The rule that a weighing is dated today or yesterday only applies in Vejning.
- **Saving a weighing once (US-OF-01):** the web app makes a key (`idempotency_key`, a UUID) for each entry in Vejning, direct or on an order line, and sends the same key when the gardener saves the entry again, e.g. after the connection dropped. `UNIQUE (organisation_id, idempotency_key) WHERE idempotency_key IS NOT NULL`. A request with a key that already has a weighing in the organisation is answered with that weighing as it was saved (200 instead of 201), before anything else is checked, so it succeeds also when the crop has been archived or the line closed since. New figures sent with the same key are ignored, and the confirmation shows the saved ones. A key used for a weighing on another order line, or without one, is a conflict (409). Two requests with the same key run one after the other under a transaction-scoped advisory lock on the organisation and the key. Imported weighings have no key. The offline queue (US-OF-02) sends each queued weighing with its key.
- **When a weighing was made (US-OF-02):** `registered_at` is the moment on the device, and `created_at` is still the server's own time when it saved the weighing. They differ when the weighing waited for a connection. The rule that a weighing is for today or yesterday is counted from `registered_at`, on the Danish day, so one that waited past two midnights keeps its day, and one that is sent at once follows the same rule as before. For a weighing on an order line the rule is about the line's delivery date. At most 14 days can pass (422 otherwise), and a time ahead of the server's is replaced by the server's, so a clock that is a few minutes fast stops nobody. Lists and «Vejet i dag» show `registered_at`. The device decides that time, so a gardener's session could date a weighing up to 14 days back. The history therefore uses the server's `created_at`, and shows the time on the device beside it when the two differ. The price is looked up on the weighing's day when the server receives it (BR-04). The rule is in `RegistrationTime` in `common`.
- **A line weighed in full takes no new weighing (US-OF-02 AC12):** a new weighing on an order line whose weighings already cover what was ordered is answered 409, and nothing is saved. Otherwise the same harvest counts twice when one gardener's weighing waits on a device and another gardener, who cannot see it, weighs the line. The line is locked while it is checked, so two devices at the same moment give one weighing. The key is looked up first, so a repeat still finds the weighing it saved, and the line can be weighed again when a weighing on it is deleted. In the app the refused weighing is under «Skal rettes» with what is weighed that day, and the gardener deletes it or saves it as a weighing without an order.
  - What the rule does not catch: a line that is only partly weighed, also when the new weighing goes past what was ordered, and weighings without a container or in one that cannot be converted, because they never make a line weighed in full. Restoring a deleted weighing («Fortryd») and correcting a weighing to more containers are not refused either.
- **Totals:** calculated in SQL over `weighing` where `deleted_at IS NULL`. No totals are stored. Planned: a sent statement stores its own (US-MO-05, #187). A deleted weighing also leaves Vejning's lists, what is weighed on its order line, «Leveret indtil nu», the list of missing prices and the import's control figures (US-VE-02).
- **Correcting a weighing (US-VE-02):** crop, customer, container, number of containers and gross weight can be corrected, never the day. Keeping the container keeps the tare the weighing was weighed with (US-VE-01 AC10), and a new container gets its tare now. The price follows BR-04: a new weight or container keeps the weighing's price and status, so only the amount follows the new net weight. A new crop or customer is another sale, so the price is looked up again with `PriceLookupService.priceFor` for the weighing's day, giving `PRICED` or `MISSING`, and a `FREE` mark is dropped. A weighing on an order line has the line's crop and customer, and an imported weighing is its spreadsheet cell, so for those two the crop and customer cannot change (409). The API says so on every weighing as `cropAndCustomerFixed`, worked out by the same rule.
- **Who changes a weighing:** `GARDENER` corrects, deletes and restores weighings dated today or yesterday, 403 for other days. `ADMIN` any day. Both read the history. `KITCHEN` is rejected (403), and a weighing in another organisation is not found (404).
- **Deleting and restoring a weighing:** deleting sets `deleted_at` and `deleted_by` and stops the weighing counting. Restoring clears both. A deleted weighing cannot be corrected, deleted again or given a price (409). When the last weighing on an order line is deleted, the line can be marked not harvested again, and a closed line is reopened, because only a line with weighings can be closed. A weighing on an order line is only restored while the line is harvested and not cancelled (409). Both are events from weighing that today's harvest listens to in the same transaction, as with prices (ADR-0009).
- **Changes at the same time (#166):** correcting, deleting, restoring, marking free and pricing a weighing, and changing or removing a line without a weighing, lock the row when they read it and hold the lock until the transaction ends. Two changes to the same row are made one after the other, in the order they get the lock, and the second sees the first: the last correction wins, the same correction twice is in the history once, and a deleted row is not brought back by a correction. A new default or customer price locks the weighings it reaches, in the order of their ids, so a weighing that is corrected to another crop or customer at the same time does not get the old one's price. The locks are always taken in the same order: a weighing first, then its order line. Weighing on an order line locks the line and adds a new weighing, but never waits for an existing one.
- **History:** every change to a weighing after it was registered writes a row to `weighing_revision` in the same transaction: `UPDATE` for a correction and for a new price or free mark (US-VE-03), with `old_values` and `new_values` as JSON, and `DELETE` and `RESTORE` without values. `changed_by` is the user who made the change, for a price from a new default or customer price the administrator who created it. Who registered the weighing and when is on the weighing itself, so there is no `CREATE` row, and the history starts with the values before the first update, or the weighing's values if it was never updated. `seq` keeps the order the rows were saved in, also when two have the same time. A change that changes nothing writes no row. The history shows names, never e-mail addresses.
- **Import after a correction:** running the spreadsheet import again finds an imported weighing that was corrected or deleted in the app and reports its cell as changed, so the run stops and nothing is overwritten. How a rerun should treat cells the farm has corrected on purpose is not decided.
- **Draft statement (US-MO-01):** one line per crop, price status and price per kg of the customer's weighings in the month that are not deleted, each counting in the month of its date (BR-07). A crop weighed at two prices is two lines, and the price is the weighing's own, also when it came from a customer price (BR-04). Weighings marked `FREE` are a line with «Gratis» and 0 kr., and weighings with `MISSING` a line with «Mangler pris» and no amount, so the statement's kg are everything delivered. A line's amount is the sum of its weighings' rounded amounts, and the total adds up the lines (BR-06). A customer that is not invoiced has no statement (409). The draft is read for any month, also for an archived customer.
- **Statement versions (planned, US-MO-05, #187):** today every statement is a draft, calculated when shown. Sending will store lines and totals as version 1. If a weighing, a line without a weighing or a delivery fee in a sent month changes, a new version can be created and compared with the previous one.
- **Harvest plan item status:** `NEW` (first week of a crop), `IN_SEASON`, `LAST_TIME` (last week it can be ordered), `PAUSE` and `FINISHED`. Kitchens can order items with `NEW`, `IN_SEASON` or `LAST_TIME`. `FINISHED` stays visible on the plan.
- **Harvest plan confirmation (planned, US-HL-06, #49):** confirming sets `confirmed`, `confirmed_at` and `confirmed_by`. Any change to the plan or its items clears `confirmed`. `confirmed_at` keeps the latest confirmation, which kitchens see.
- **Crop:** `UNIQUE (organisation_id, lower(name), lower(coalesce(variety, '')))` (D7). `category_id` is required, `plant_family_id` is nullable, and `expected_from_week` and `expected_to_week` are both null or both 1–53 (D8). `to_week` may be lower than `from_week` when the season spans the year boundary. A crop is never deleted: it is archived, disappears from choices and keeps its history.
- **Category and plant family:** unique name per organisation, regardless of letter case. They are created and renamed, not deleted.
- **Crop containers:** `crop_container` lists the containers that can be chosen for a crop in the harvest plan and orders. It may be empty (D8). A crop and its containers belong to the same organisation, which the API checks.
- **Customer:** unique name per organisation, regardless of letter case. `invoiced` decides whether the customer gets a monthly statement (US-MO-01). `delivery_fee_applies` decides whether Vejning shows the delivery fee switch for the customer and whether delivery days and fees are shown on the monthly statement (US-PR-07). It only has an effect for invoiced customers. A customer is never deleted: it is archived, disappears from choices and keeps its history and its name.
- **Customer tag:** `customer.tag_colour` is a key from the fixed set of eight colours in the style guide's CustomerTag (`BLAABAER`, `KOBBER`, `HINDBAER`, `FJORD`, `LYNG`, `MULD`, `HIMMEL`, `SOLSIKKE`, in the palette's order), like `container.icon`. The API rejects other keys. The tag shows the first letter of the customer's name in that colour, so only the colour is stored, and the name never decides it. The colour is `UNIQUE (organisation_id, tag_colour) WHERE NOT archived`, which with eight colours also limits an organisation to eight active customers (US-MD-07, BR-14). A new customer without a chosen colour gets the first free one in palette order, a change without a colour keeps the customer's own, and a ninth active customer is rejected with 409. An archived customer keeps its colour but does not occupy it. When it is restored, it keeps its colour if no active customer has taken it meanwhile, else it gets the first free one, and with eight active customers the restore is rejected with 409.
- **Colours of existing customers:** migration V17 gives every existing customer, also those from the spreadsheet import, a colour in palette order per organisation, active customers first. The order of creation cannot be used: the table has no creation time and the ids are random UUIDs. Invoiced customers come first, then the name decides the order. The name is used only to make this one fill predictable: from then on the administrator chooses the colour, or the first free one is given. Archived customers continue the palette from the start and may share colours. The migration stops with an error if an organisation has more than eight active customers.
- **Kitchen user and customer:** `app_user.customer_id` is the customer a `KITCHEN` user orders for. Only a user with the `KITCHEN` role can be linked, and only to a customer in the same organisation that is not archived. The API checks this, because the roles are rows in `user_role`. Removing the `KITCHEN` role removes the link. Archiving a customer keeps the links to it.
- **At least one administrator:** an organisation always keeps an administrator who can act: an active user with `ADMIN` who has chosen their own password, since a user with a temporary password has no roles until they choose one (US-AU-03). Deactivating a user or removing their `ADMIN` role is refused with 409 if it would leave none. The request locks the organisation's row (`SELECT ... FOR NO KEY UPDATE`) before it reads the user and checks the rule, so two administrators who remove each other at the same moment are handled one after the other, and the second sees the first's change (#91). The operator's recovery (#85) counts every active administrator, also one with a temporary password, and is unchanged.
- **Season:** a season is a template in ISO weeks that repeats every year, which is why it stores `from_week` and `to_week` and not dates (ADR-0005 point 4 still holds: the dates are worked out for a given year, never stored). Both weeks are required and 1–53. `to_week` lower than `from_week` means the season spans the year boundary, e.g. winter from week 49 to week 12. A season across the year boundary belongs to the year it starts in, so winter 2026 runs from Monday of week 49 of 2026 to Sunday of week 12 of 2027, as the farm has confirmed. It is shown with both years, "Winter 2026/27", and only under the year it starts in (US-MD-08). Week 53 in a year with only 52 ISO weeks means the year's last week. The name is unique per organisation, regardless of letter case. Seasons may overlap, e.g. summer and autumn. Nothing points at a season yet, so it is deleted, not archived. A later story that links data to a season must reject deleting a season in use with 409.
- **Container icon:** `container.icon` is one of the keys `CRATE`, `LOW_CRATE`, `BUCKET`, `TUB` and `BAG`. The API rejects other keys, and the web app draws each key. A container with its own name and tare, such as a half crate, reuses one of these icons (here `LOW_CRATE`).
- **Container fraction:** `counts_as_container_id`, `counts_as_numerator` and `counts_as_denominator` are all null or all set. Numerator and denominator are whole numbers from 1 to 99, and the fraction is stored reduced (2/4 as 1/2). The arithmetic uses exact fractions, never decimals. The container pointed at is in the same organisation and does not point at a third container, so there is one level, and a container cannot point at itself. An order line is converted to the plan's container as follows: same container (1), the line's container counts as the plan's (the fraction), the plan's container counts as the line's (1 / the fraction), or both count as the same container (the ratio of their fractions) (D9).
- **Delivery fee:** a `delivery_fee` row counts while it is not marked deleted, and its amount is looked up in the `delivery_fee_rate` valid on the delivery day, the latest that starts on or before it. The amount is not stored on the fee, and `delivery_fee` has no foreign key to the rate: the dotted line in the diagram is this lookup by date. So an amount saved from a date reaches every delivery from that date, also fees set before it was saved, and a fee set later for an earlier day gets that day's amount (US-PR-07 AC1). Only the draft looks it up: a sent statement will keep the amounts it was sent with (planned, D4). Rates are never deleted, and saving an amount from a date that already has one replaces it, so a fee that was set with an amount keeps one. A fee cannot be set for a day before the first rate (409). Saving and reading the amounts is for `ADMIN` only. Removing the fee sets `deleted_at` and `deleted_by`, and setting it again creates a new row, so `UNIQUE (customer_id, delivered_on) WHERE deleted_at IS NULL`. A `GARDENER` without `ADMIN` sets or removes the fee in Vejning for today or yesterday, and `ADMIN` for any day on the monthly statement. The day of a change from Vejning is the day it was made on the device (US-PR-07). Planned: this also holds when it is sent later from the offline queue (US-OF-05, #171). The fee can be set before the first weighing of the day, but a fee on a day without weighings (none yet, or all deleted) does not count. It can only be set for an invoiced customer with `delivery_fee_applies` (409 otherwise). The draft statement has one fee line per delivery day with the fee set, and its total is the crop lines plus the fee lines. A customer whose switch is turned off has no delivery days and no fees on the statement, but its rows are kept.
- **Line without a weighing:** `unweighed_line` belongs to a customer and a date and is part of the draft for the month of its date (US-MO-04). The customer must be invoiced, which the API checks. `source` is `VEJNING` when a gardener registers it on the day in Vejning and `STATEMENT` when the admin adds it on the monthly statement, and the statement shows it. The date of a line from Vejning is the day it was registered on the device. Planned: this also holds when it is sent later from the offline queue (US-OF-05, #171). A `GARDENER` without `ADMIN` adds lines dated today or yesterday and changes or removes lines from Vejning dated today or yesterday. `ADMIN` can add, change and remove any line. Anything else is 403, also a line dated another day. A `GARDENER` without `ADMIN` cannot add or change lines with `source = STATEMENT`. The customer, text, quantity and price can be changed in place, which sets `changed_at` and `changed_by`, but never the date or the source. Removing a line sets `deleted_at` and `deleted_by`. There is no history table as for weighings: the lines are invoicing, not documentation for the organic inspection, and a sent statement will keep its own copy (decided 2026-12-18). Planned (US-MO-05, #187): sending copies it into `statement_line` with `line_type = UNWEIGHED`, so a sent version does not change (D4). The text is 1 to 100 characters, `quantity` 1 to 9,999, `unit_price >= 0` with at most two decimals, and the amount is quantity × unit price, exact in øre and never rounded. It counts in the statement's total in kr., not in its kg, and `MonthlyStatement` is the one place the total is added up. Like a weighing, a new line carries the device's `idempotency_key`, unique per organisation, so saving it again answers the saved line with 200. Planned: the offline queue sends the line with its key (US-OF-05, #171). The lines are not in Overblik's totals (US-OV-01, US-OV-02), as the delivery fee is not, so Overblik's kr. and the sum of the monthly statements can differ. They are never in the harvest record (US-OV-05).
- **Retention:** data is kept for at least five years, and registrations are never deleted. The five years are confirmed in the authority's guidance on organic farming (Vejledning om økologisk jordbrugsproduktion, 2025, chapter 8). Whether the content is enough for the organic inspection is still open (US-OV-05). Registrations are weighings, lines without a weighing, delivery fees, harvest plans and orders. They are marked deleted with `deleted_at` and `deleted_by` and no longer count, but stay in the database. Weighings also keep their history in `weighing_revision`. Prices and seasons are configuration and may be deleted, because a weighing copies the price it used. Planned: a sent statement is a registration too and is never deleted (US-MO-05, #187).
- **Organisation scope:** every table has `organisation_id`, and every query filters on it. The only exceptions are `organisation` itself, `user_role`, which belongs to a user, and `crop_container`, which belongs to a crop. To keep the diagram readable, the column is only drawn on `app_user`.
- **Types:** money as `numeric(10,2)`, weights as `int` grams, dates as `date`, weeks are ISO 8601 and used for display and input only.

## Entity relationship diagram

```mermaid
erDiagram
    organisation ||--o{ app_user : has
    organisation ||--o{ customer : has
    organisation ||--o{ crop : has
    organisation ||--o{ season : has
    app_user }o--o| customer : "kitchen of"
    app_user ||--o{ user_role : has
    category ||--o{ crop : groups
    plant_family |o--o{ crop : groups
    crop ||--o{ crop_container : allows
    container |o--o{ container : "counts as"
    container ||--o{ crop_container : "allowed for"
    crop ||--o{ crop_price : "default price"
    crop ||--o{ customer_price : "price exception"
    customer ||--o{ customer_price : gets
    harvest_plan ||--o{ harvest_plan_item : contains
    crop ||--o{ harvest_plan_item : "planned as"
    container |o--o{ harvest_plan_item : "quantity in"
    harvest_plan_item ||--o{ order_line : "ordered as"
    customer ||--o{ order_line : orders
    container ||--o{ order_line : "quantity in"
    order_line |o--o{ weighing : "weighed as"
    crop ||--o{ weighing : of
    customer ||--o{ weighing : for
    container |o--o{ weighing : "weighed in"
    weighing ||--o{ weighing_revision : history
    customer ||--o{ delivery_fee : "charged for a day"
    delivery_fee_rate ||..o{ delivery_fee : "amount on the delivery day"
    customer ||--o{ monthly_statement : "gets (planned)"
    monthly_statement ||--o{ statement_line : "contains (planned)"
    customer ||--o{ unweighed_line : "lines without a weighing"

    organisation {
        uuid id PK
        text name
        text organic_cert_number "nullable"
    }
    app_user {
        uuid id PK
        uuid organisation_id FK
        uuid customer_id FK "nullable, KITCHEN only"
        text name
        text email UK
        text password_hash
        boolean must_change_password
        boolean active
    }
    user_role {
        uuid user_id PK
        text role PK "GARDENER, KITCHEN, ADMIN"
    }
    customer {
        uuid id PK
        text name "UK per organisation, any case"
        boolean invoiced
        boolean delivery_fee_applies
        text tag_colour "fixed set, UK per organisation among active"
        boolean archived
    }
    category {
        uuid id PK
        text name
    }
    plant_family {
        uuid id PK
        text name
    }
    crop {
        uuid id PK
        uuid category_id FK
        uuid plant_family_id FK "nullable"
        text name "UK with variety per organisation"
        text variety "nullable"
        int expected_from_week "nullable, pair with to"
        int expected_to_week "nullable, may be lower than from"
        boolean archived
    }
    container {
        uuid id PK
        text name
        text icon "CRATE, LOW_CRATE, BUCKET, TUB, BAG"
        int tare_grams "> 0"
        uuid counts_as_container_id FK "nullable, set with the fraction"
        int counts_as_numerator "nullable, 1-99"
        int counts_as_denominator "nullable, 1-99, reduced"
        boolean active
    }
    crop_container {
        uuid crop_id PK
        uuid container_id PK
    }
    season {
        uuid id PK
        text name "UK per organisation, any case"
        int from_week "ISO week 1-53"
        int to_week "may be lower than from_week"
    }
    crop_price {
        uuid id PK
        uuid crop_id FK
        date valid_from
        date valid_to "nullable, until the next price"
        daterange valid_period "generated, EXCLUDE overlap per crop"
        numeric price_per_kg "> 0"
    }
    customer_price {
        uuid id PK
        uuid crop_id FK
        uuid customer_id FK
        date valid_from
        date valid_to "nullable, until the customer's next price"
        daterange valid_period "generated, EXCLUDE overlap per crop and customer"
        numeric price_per_kg "> 0"
        text note "planned, US-PR-04 #28"
    }
    harvest_plan {
        uuid id PK
        int iso_year
        int iso_week "UK per organisation and year among not deleted"
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable, set with deleted_at"
        boolean confirmed "planned, US-HL-06 #49, false after any change"
        timestamptz confirmed_at "planned, US-HL-06 #49"
        uuid confirmed_by FK "planned, US-HL-06 #49"
    }
    harvest_plan_item {
        uuid id PK
        uuid harvest_plan_id FK
        uuid crop_id FK
        text status "NEW, IN_SEASON, LAST_TIME, PAUSE, FINISHED"
        int container_count "nullable, both or neither"
        uuid container_id FK "nullable, both or neither"
        text note "to the kitchens, nullable"
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable, set with deleted_at"
        uuid reserved_for_customer_id FK "planned, US-HL-05 #48, nullable"
    }
    order_line {
        uuid id PK
        uuid harvest_plan_item_id FK
        uuid customer_id FK
        date delivery_date
        int container_count
        uuid container_id FK
        text note "nullable"
        uuid entered_by FK
        timestamptz created_at
        bigint entry_order "the order the lines were saved in"
        timestamptz harvested_at "nullable"
        uuid harvested_by FK "nullable"
        timestamptz closed_at "nullable, closed by the gardener"
        uuid closed_by FK "nullable"
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable, set with deleted_at"
    }
    weighing {
        uuid id PK
        uuid order_line_id FK "nullable"
        uuid crop_id FK
        uuid customer_id FK
        date weighed_on
        uuid container_id FK "nullable"
        int container_count
        int tare_grams_each "copied from container"
        int gross_grams
        int net_grams "CHECK > 0"
        numeric price_per_kg "copied, nullable"
        text price_status "PRICED, MISSING, FREE"
        text source "SCALE, SPREADSHEET"
        uuid idempotency_key "nullable, the device's key for the entry, unique per organisation"
        uuid created_by FK
        timestamptz created_at
        timestamptz registered_at "when it was made on the device, before created_at if it waited"
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable, set with deleted_at"
    }
    weighing_revision {
        uuid id PK
        bigint seq "the order the rows were saved in"
        uuid weighing_id FK
        text change_type "UPDATE, DELETE, RESTORE"
        jsonb old_values "nullable, UPDATE only"
        jsonb new_values "nullable, UPDATE only"
        uuid changed_by FK
        timestamptz changed_at
    }
    delivery_fee_rate {
        uuid id PK
        date valid_from "UK per organisation"
        numeric amount ">= 0"
    }
    delivery_fee {
        uuid id PK
        uuid customer_id FK
        date delivered_on "UK per customer among not deleted"
        uuid created_by FK
        timestamptz created_at
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable"
    }
    monthly_statement["monthly_statement (planned, US-MO-05 #187)"] {
        uuid id PK
        uuid customer_id FK
        int year
        int month
        int version "UK per customer and month"
        text organic_cert_number "copied"
        int total_net_grams
        numeric total_amount
        uuid created_by FK
        timestamptz sent_at
    }
    statement_line["statement_line (planned, US-MO-05 #187)"] {
        uuid id PK
        uuid monthly_statement_id FK
        text line_type "CROP, DELIVERY_FEE, UNWEIGHED"
        text description "crop name copied"
        int net_grams
        numeric price_per_kg
        int quantity "nullable, UNWEIGHED only"
        numeric unit_price "nullable, UNWEIGHED only"
        numeric amount
        text note
    }
    unweighed_line {
        uuid id PK
        uuid customer_id FK "invoiced customers only"
        date line_date "day registered on the device"
        text source "VEJNING, STATEMENT"
        text description
        int quantity ">= 1"
        numeric unit_price ">= 0"
        uuid idempotency_key "nullable, the device's key for the entry, unique per organisation"
        uuid created_by FK
        timestamptz created_at
        uuid changed_by FK "nullable"
        timestamptz changed_at "nullable"
        timestamptz deleted_at "nullable, soft delete"
        uuid deleted_by FK "nullable"
    }
```

## Order line states

The state is not stored as a column. It is derived from `harvested_at`, `closed_at` and what has been weighed against the line, as a number of the ordered container (D10).

```mermaid
stateDiagram-v2
    [*] --> Ordered : kitchen orders
    Ordered --> Harvested : gardener marks harvested
    Harvested --> Ordered : undo, only without weighings
    Harvested --> PartlyWeighed : weighing, less than ordered
    Harvested --> Weighed : weighing, all or more than ordered
    PartlyWeighed --> Weighed : the rest is weighed
    PartlyWeighed --> Weighed : gardener closes the line (less harvested than ordered)
    Weighed --> PartlyWeighed : gardener reopens a closed line
    Weighed --> PartlyWeighed : a weighing is deleted
    PartlyWeighed --> Harvested : the last weighing is deleted, a closed line is reopened
    Ordered --> [*] : order deleted
    Weighed --> [*]

    note right of Harvested
        Weighing shows a warning while a line
        is Harvested or PartlyWeighed
    end note
```

- Weighing more than ordered is allowed. The line is then Weighed, and what was weighed is what is invoiced.
- A weighing without an order line (e.g. surplus for the farm shop) is allowed and has no state.
