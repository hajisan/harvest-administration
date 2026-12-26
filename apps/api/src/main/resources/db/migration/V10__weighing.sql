-- Weighings: what was harvested and weighed for a customer on a day (US-VE-01,
-- docs/design/data-model.md). The tare and the price per kg are copied onto the weighing, so later
-- changes to a container or a price never change an old weighing (AC10, AC11).
-- The link to an order line (US-BE-01, US-VE-04), soft delete and history (US-VE-02) and weighings
-- marked free (US-VE-03) get their columns in their own stories. Until then every weighing is a
-- direct registration (AC6).

CREATE TABLE weighing (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    crop_id         uuid NOT NULL REFERENCES crop (id),
    customer_id     uuid NOT NULL REFERENCES customer (id),
    -- The day on the device, so a weighing queued offline before midnight keeps its day.
    weighed_on      date NOT NULL,
    container_id    uuid REFERENCES container (id),
    container_count int  NOT NULL,
    tare_grams_each int  NOT NULL,
    gross_grams     int  NOT NULL CHECK (gross_grams > 0),
    net_grams       int  NOT NULL CHECK (net_grams > 0),
    price_per_kg    numeric(10, 2) CHECK (price_per_kg > 0),
    price_status    text NOT NULL CHECK (price_status IN ('PRICED', 'MISSING')),
    created_by      uuid NOT NULL REFERENCES app_user (id),
    created_at      timestamptz NOT NULL,
    -- Without a container nothing is subtracted. With one, at least one of it is on the scale.
    CONSTRAINT weighing_tare CHECK (
        (container_id IS NULL AND container_count = 0 AND tare_grams_each = 0)
        OR (container_id IS NOT NULL AND container_count > 0 AND tare_grams_each > 0)),
    CONSTRAINT weighing_net CHECK (net_grams = gross_grams - container_count * tare_grams_each),
    CONSTRAINT weighing_price CHECK ((price_status = 'PRICED') = (price_per_kg IS NOT NULL))
);

-- Weighings are read per organisation and day: today's weighings, and later totals per period.
CREATE INDEX weighing_organisation_day ON weighing (organisation_id, weighed_on);
