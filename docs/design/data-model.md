# Data model

Status: agreed 2026-12-05, updated 2026-12-09 to match the design prototype (containers as the only unit of quantity, derived deliveries) and with the crop rules from US-MD-01, and 2026-12-10 with the customer rules from US-MD-02, the season rules from US-MD-04, design rounds 3 and 4 (container fractions, delivery fee per customer, customer tag, manual statement lines) and the price periods from US-PR-01. Implements ADR-0004 (PostgreSQL) and ADR-0005 (organisations, plant families, seasons). Names follow the domain glossary in `CLAUDE.md`.

## Design decisions

| # | Question | Decision |
| --- | --- | --- |
| D1 | How is "partly weighed" measured? | A weighing stores the number of containers. An order line of 3 crates is partly weighed when 2 crates are weighed. |
| D2 | One price for both kitchens | A default price per crop, with exceptions per customer. The customer price wins if it exists. |
| D3 | Today's harvest | A status on the order line: harvested when and by whom. No separate table. |
| D4 | Monthly statement | A snapshot when it is sent. A sent statement never changes. A correction creates a new version, so versions can be compared. |
| D5 | Quantity | Containers are the only unit of quantity. Quantities in the harvest plan and orders are number × container. There is no separate unit such as kg, piece or bunch. A weighing is always net grams. A crop is linked to the containers relevant to it. A half crate is a container of its own with its own tare. A container can count as a fraction of another container (D9). |
| D6 | Delivery | A customer and a date with at least one weighing for the customer. It is not stored. The admin ticks the delivery fee per day on the monthly statement, which stores a `delivery_fee` row. |
| D7 | When are two crops the same? | Name and variety together are unique per organisation, regardless of letter case. A missing variety counts as empty. "Kale, Red Russian" is stored as name "Kale" and variety "Red Russian", so "Kale, Nero di Toscana" can exist next to it. Archived crops keep their name. |
| D8 | What must a crop have? | A name and a category. Plant family is optional, and so are the expected weeks, but the weeks come in pairs: both or neither. A crop can be saved without containers. The spreadsheet data has neither plant families nor containers, so the import (US-IM-01) must be able to create crops without them. |
| D9 | How is "left to order" counted across containers? | A container can point at another container with a fraction, e.g. "Half crate" counts as 0.5 "Crate". What is left is the plan's quantity minus the week's order lines converted to the plan's container. A line in a container that cannot be converted is not subtracted (US-BE-01). |

## Rules the diagram cannot show

- **No overlapping prices:** exclusion constraints on `crop_price (organisation_id, crop_id, valid_period WITH &&)` and `customer_price (organisation_id, crop_id, customer_id, valid_period WITH &&)`. Requires the `btree_gist` extension.
- **Price periods:** `crop_price` stores `valid_from` and `valid_to` as plain dates, both included, so JPA maps them without an extra library. `valid_period` is a generated column, `daterange(valid_from, valid_to, '[]')`, and the exclusion constraint works on it (ADR-0004). A missing `valid_to` means the price is valid until a new one starts. A default price is set from Monday of an ISO week and runs until the next price of the crop starts. The price valid on that Monday ends the day before (US-PR-01 AC2). A second price from the same day overlaps and is rejected by the constraint with 409 (AC3). Correcting a price changes only the amount. Deleting a price gives its period to the price that ended the day before, so deleting undoes adding. `customer_price` gets the same columns in US-PR-03.
- **Price at weighing:** customer price for (crop, customer, date), else default price for (crop, date), else `price_status = MISSING`. The price and tare used are copied onto the weighing, so later changes to prices or containers do not change old weighings. Exception: weighings with a missing price get the price when one is created for their date.
- **Net weight:** `gross_grams - container_count * tare_grams_each`, with `CHECK (net_grams > 0)`.
- **Totals:** calculated in SQL over `weighing` where `deleted_at IS NULL`. Totals are only stored in sent statements.
- **History:** every change to a weighing writes a row to `weighing_revision` in the same transaction. Weighings are soft-deleted.
- **Statement versions:** the current month's draft is calculated when shown. Sending stores lines and totals as version 1. If a weighing in a sent month changes, a new version can be created and compared with the previous one.
- **Harvest plan item status:** `NEW` (first week of a crop), `IN_SEASON`, `LAST_TIME` (last week it can be ordered), `PAUSE` and `FINISHED`. Kitchens can order items with `NEW`, `IN_SEASON` or `LAST_TIME`. `FINISHED` stays visible on the plan.
- **Harvest plan confirmation:** confirming sets `confirmed`, `confirmed_at` and `confirmed_by`. Any change to the plan or its items clears `confirmed`. `confirmed_at` keeps the latest confirmation, which kitchens see.
- **Crop:** `UNIQUE (organisation_id, lower(name), lower(coalesce(variety, '')))` (D7). `category_id` is required, `plant_family_id` is nullable, and `expected_from_week` and `expected_to_week` are both null or both 1–53 (D8). `to_week` may be lower than `from_week` when the season spans the year boundary. A crop is never deleted: it is archived, disappears from choices and keeps its history.
- **Category and plant family:** unique name per organisation, regardless of letter case. They are created and renamed, not deleted.
- **Crop containers:** `crop_container` lists the containers that can be chosen for a crop in the harvest plan and orders. It may be empty (D8). A crop and its containers belong to the same organisation, which the API checks.
- **Customer:** unique name per organisation, regardless of letter case. `invoiced` decides whether the customer gets a monthly statement (US-MO-01). `delivery_fee_applies` decides whether delivery days and fees are shown on the monthly statement (US-PR-07). It only has an effect for invoiced customers. A customer is never deleted: it is archived, disappears from choices and keeps its history and its name.
- **Customer tag:** `customer.tag_colour` is a key from the fixed set of eight colours in the style guide's CustomerTag, like `container.icon`. The API rejects other keys. The tag shows the first letter of the customer's name in that colour, so only the colour is stored. The colour is `UNIQUE (organisation_id, tag_colour) WHERE NOT archived`. A new customer without a chosen colour gets the first free one, and a ninth active customer is rejected with 409 (US-MD-07). Existing customers get colours in a migration, in creation order.
- **Kitchen user and customer:** `app_user.customer_id` is the customer a `KITCHEN` user orders for. Only a user with the `KITCHEN` role can be linked, and only to a customer in the same organisation that is not archived. The API checks this, because the roles are rows in `user_role`. Removing the `KITCHEN` role removes the link. Archiving a customer keeps the links to it.
- **Season:** a season is a template in ISO weeks that repeats every year, which is why it stores `from_week` and `to_week` and not dates (ADR-0005 point 4 still holds: the dates are worked out for a given year, never stored). Both weeks are required and 1–53. `to_week` lower than `from_week` means the season spans the year boundary, e.g. winter from week 49 to week 12. A season across the year boundary belongs to the year it starts in, so winter 2026 runs from Monday of week 49 of 2026 to Sunday of week 12 of 2027 (awaiting confirmation with the farm, US-MD-04 AC2). Week 53 in a year with only 52 ISO weeks means the year's last week. The name is unique per organisation, regardless of letter case. Seasons may overlap, e.g. summer and autumn. Nothing points at a season yet, so it is deleted, not archived. A later story that links data to a season must reject deleting a season in use with 409.
- **Container icon:** `container.icon` is one of the keys `CRATE`, `LOW_CRATE`, `BUCKET`, `TUB` and `BAG`. The API rejects other keys, and the web app draws each key. A container with its own name and tare, such as a half crate, reuses one of these icons (here `LOW_CRATE`).
- **Container fraction:** `counts_as_container_id` and `counts_as_fraction` are both null or both set. The fraction is above 0. The container pointed at is in the same organisation and does not point at a third container, so there is one level, and a container cannot point at itself. An order line is converted to the plan's container as follows: same container (1), the line's container counts as the plan's (the fraction), the plan's container counts as the line's (1 / the fraction), or both count as the same container (the ratio of their fractions) (D9).
- **Delivery fee:** a `delivery_fee` row exists only while the fee is ticked for a customer and a day, and its amount comes from the `delivery_fee_rate` valid on that day. A fee on a day without weighings (all deleted) does not count.
- **Manual statement line:** `statement_manual_line` belongs to a customer and a month and is part of the draft (US-MO-04). Removing it deletes the row. Sending copies it into `statement_line` with `line_type = MANUAL`, so a sent version does not change (D4). `quantity >= 1`, `unit_price >= 0`, and the amount is quantity × unit price. It counts in `total_amount`, not in `total_net_grams`.
- **Organisation scope:** every business table has `organisation_id`, and every query filters on it. It is only drawn on `organisation` below to keep the diagram readable.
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
    plant_family ||--o{ crop : groups
    crop ||--o{ crop_container : allows
    container |o--o{ container : "counts as"
    container ||--o{ crop_container : "allowed for"
    crop ||--o{ crop_price : "default price"
    crop ||--o{ customer_price : "price exception"
    customer ||--o{ customer_price : gets
    harvest_plan ||--o{ harvest_plan_item : contains
    crop ||--o{ harvest_plan_item : "planned as"
    container ||--o{ harvest_plan_item : "quantity in"
    harvest_plan_item ||--o{ order_line : "ordered as"
    customer ||--o{ order_line : orders
    container ||--o{ order_line : "quantity in"
    order_line |o--o{ weighing : "weighed as"
    crop ||--o{ weighing : of
    customer ||--o{ weighing : for
    container |o--o{ weighing : "weighed in"
    weighing ||--o{ weighing_revision : history
    customer ||--o{ delivery_fee : "charged for a day"
    delivery_fee_rate ||--o{ delivery_fee : "amount from"
    customer ||--o{ monthly_statement : gets
    monthly_statement ||--o{ statement_line : contains
    customer ||--o{ statement_manual_line : "manual lines"

    organisation {
        uuid id PK
        text name
        text organic_cert_number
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
        uuid counts_as_container_id FK "nullable, pair with fraction"
        numeric counts_as_fraction "nullable, > 0"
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
        daterange valid_period "EXCLUDE overlap per crop and customer"
        numeric price_per_kg
        text note
    }
    harvest_plan {
        uuid id PK
        int iso_year
        int iso_week "UK per organisation"
        boolean confirmed "false after any change"
        timestamptz confirmed_at
        uuid confirmed_by FK
    }
    harvest_plan_item {
        uuid id PK
        uuid harvest_plan_id FK
        uuid crop_id FK
        text status "NEW, IN_SEASON, LAST_TIME, PAUSE, FINISHED"
        int container_count
        uuid container_id FK
        text note "to the kitchens, nullable"
        uuid reserved_for_customer_id FK "nullable"
    }
    order_line {
        uuid id PK
        uuid harvest_plan_item_id FK
        uuid customer_id FK
        date delivery_date
        int container_count
        uuid container_id FK
        text note
        uuid entered_by FK
        timestamptz harvested_at "nullable"
        uuid harvested_by FK "nullable"
        timestamptz closed_at "nullable, weighed in full"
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
        uuid created_by FK
        timestamptz created_at
        timestamptz deleted_at "nullable, soft delete"
    }
    weighing_revision {
        uuid id PK
        uuid weighing_id FK
        text change_type "CREATE, UPDATE, DELETE, RESTORE"
        jsonb old_values
        uuid changed_by FK
        timestamptz changed_at
    }
    delivery_fee_rate {
        uuid id PK
        numeric amount
        date valid_from
    }
    delivery_fee {
        uuid id PK
        uuid customer_id FK
        date delivered_on "UK per customer"
        numeric fee_amount "copied from rate"
        uuid created_by FK
    }
    monthly_statement {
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
    statement_line {
        uuid id PK
        uuid monthly_statement_id FK
        text line_type "CROP, DELIVERY_FEE, MANUAL"
        text description "crop name copied"
        int net_grams
        numeric price_per_kg
        int quantity "nullable, MANUAL only"
        numeric unit_price "nullable, MANUAL only"
        numeric amount
        text note
    }
    statement_manual_line {
        uuid id PK
        uuid customer_id FK
        int year
        int month
        text description
        int quantity ">= 1"
        numeric unit_price ">= 0"
        uuid created_by FK
        timestamptz created_at
    }
```

## Order line states

The state is not stored as a column. It is derived from `harvested_at`, `closed_at` and what has been weighed against the line (number of containers).

```mermaid
stateDiagram-v2
    [*] --> Ordered : kitchen orders
    Ordered --> Harvested : gardener marks harvested
    Harvested --> Ordered : undo
    Harvested --> PartlyWeighed : weighing, less than ordered
    Harvested --> Weighed : weighing, all or more than ordered
    PartlyWeighed --> Weighed : the rest is weighed
    PartlyWeighed --> Weighed : gardener closes the line (less harvested than ordered)
    Weighed --> PartlyWeighed : a weighing is deleted
    Ordered --> [*] : order deleted
    Weighed --> [*]

    note right of Harvested
        Weighing shows a warning while a line
        is Harvested or PartlyWeighed
    end note
```

- Weighing more than ordered is allowed. The line is then Weighed, and what was weighed is what is invoiced.
- A weighing without an order line (e.g. surplus for the farm shop) is allowed and has no state.
