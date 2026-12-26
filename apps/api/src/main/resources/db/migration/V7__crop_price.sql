-- Default price per kg for a crop, valid for a period and for every customer (US-PR-01,
-- ADR-0004, docs/design/data-model.md). The periods of one crop must never overlap, so that
-- exactly one price is valid on a day. The database enforces it, also when two administrators
-- save at the same moment.

-- Lets the exclusion constraint combine equality on uuids with overlap on ranges. A trusted
-- extension since PostgreSQL 13, so the database owner may create it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE crop_price (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    crop_id         uuid NOT NULL REFERENCES crop (id),
    -- Both days included. No end means the price is valid until a new one starts.
    valid_from      date NOT NULL,
    valid_to        date,
    -- Derived, so the application maps plain dates and the constraint still works on a range.
    valid_period    daterange NOT NULL GENERATED ALWAYS AS (daterange(valid_from, valid_to, '[]')) STORED,
    price_per_kg    numeric(10, 2) NOT NULL CHECK (price_per_kg > 0),
    CONSTRAINT crop_price_period_order CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT crop_price_no_overlap
        EXCLUDE USING gist (organisation_id WITH =, crop_id WITH =, valid_period WITH &&)
);
