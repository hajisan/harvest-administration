-- Containers with their own tare (US-MD-03, docs/design/data-model.md).
-- The icon is a key from the fixed set in ContainerIcon. Old weighings keep the tare they were
-- weighed with, because the weighing stores its own copy of it.

CREATE TABLE container (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    name            text NOT NULL CHECK (length(btrim(name)) > 0),
    icon            text NOT NULL CHECK (icon IN ('CRATE', 'LOW_CRATE', 'BUCKET', 'TUB', 'BAG')),
    tare_grams      int  NOT NULL CHECK (tare_grams > 0),
    active          boolean NOT NULL DEFAULT true
);

-- Two containers called "Crate" would be indistinguishable when weighing.
CREATE UNIQUE INDEX container_organisation_name_key ON container (organisation_id, lower(name));
