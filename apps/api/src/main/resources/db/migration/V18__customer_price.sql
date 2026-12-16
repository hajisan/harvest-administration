-- A customer's own price per kg for a crop in a period, an exception to the default price in
-- crop_price (US-PR-03, D2 in docs/design/data-model.md). The periods of one crop and customer must
-- never overlap, so at most one customer price is valid on a day. A customer price may overlap the
-- default price: where both are valid, the customer price wins.

CREATE TABLE customer_price (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    crop_id         uuid NOT NULL REFERENCES crop (id),
    customer_id     uuid NOT NULL REFERENCES customer (id),
    -- Both days included. No end means the price is valid until the customer's next price starts.
    valid_from      date NOT NULL,
    valid_to        date,
    valid_period    daterange NOT NULL GENERATED ALWAYS AS (daterange(valid_from, valid_to, '[]')) STORED,
    price_per_kg    numeric(10, 2) NOT NULL CHECK (price_per_kg > 0),
    CONSTRAINT customer_price_period_order CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT customer_price_no_overlap
        EXCLUDE USING gist (organisation_id WITH =, crop_id WITH =, customer_id WITH =, valid_period WITH &&)
);
