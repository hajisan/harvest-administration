-- Crops with category, plant family and the containers they can be chosen in (US-MD-01,
-- docs/design/data-model.md D7 and D8). Nothing here is deleted: crops are archived, and
-- categories and plant families are renamed, so old weighings keep pointing at them.

CREATE TABLE category (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    name            text NOT NULL CHECK (length(btrim(name)) > 0)
);

CREATE UNIQUE INDEX category_organisation_name_key ON category (organisation_id, lower(name));

CREATE TABLE plant_family (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    name            text NOT NULL CHECK (length(btrim(name)) > 0)
);

CREATE UNIQUE INDEX plant_family_organisation_name_key ON plant_family (organisation_id, lower(name));

CREATE TABLE crop (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id    uuid NOT NULL REFERENCES organisation (id),
    category_id        uuid NOT NULL REFERENCES category (id),
    -- Optional, because the spreadsheet data the import starts from has no plant families.
    plant_family_id    uuid REFERENCES plant_family (id),
    name               text NOT NULL CHECK (length(btrim(name)) > 0),
    variety            text CHECK (variety IS NULL OR length(btrim(variety)) > 0),
    expected_from_week int CHECK (expected_from_week BETWEEN 1 AND 53),
    -- May be lower than expected_from_week when the season spans the year boundary.
    expected_to_week   int CHECK (expected_to_week BETWEEN 1 AND 53),
    archived           boolean NOT NULL DEFAULT false,
    CONSTRAINT crop_expected_weeks_pair CHECK ((expected_from_week IS NULL) = (expected_to_week IS NULL))
);

-- "Kale, Red Russian" and "Kale, Nero di Toscana" are two crops, two "Kale, Red Russian" are one.
CREATE UNIQUE INDEX crop_organisation_name_variety_key
    ON crop (organisation_id, lower(name), lower(coalesce(variety, '')));

CREATE INDEX crop_category_idx ON crop (category_id);
CREATE INDEX crop_plant_family_idx ON crop (plant_family_id);

-- The containers a crop can be chosen in for the harvest plan and orders. May be empty.
CREATE TABLE crop_container (
    crop_id      uuid NOT NULL REFERENCES crop (id),
    container_id uuid NOT NULL REFERENCES container (id),
    PRIMARY KEY (crop_id, container_id)
);

CREATE INDEX crop_container_container_idx ON crop_container (container_id);
