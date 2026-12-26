-- The farm's own seasons in ISO weeks (US-MD-04, ADR-0005, docs/design/data-model.md). A season is
-- a template that repeats every year, so it stores weeks, and the dates are worked out for a given
-- year. Nothing points at a season yet, so it can be deleted.

CREATE TABLE season (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    name            text NOT NULL CHECK (length(btrim(name)) > 0),
    from_week       int NOT NULL CHECK (from_week BETWEEN 1 AND 53),
    -- Lower than from_week when the season spans the year boundary, e.g. week 49 to week 12.
    to_week         int NOT NULL CHECK (to_week BETWEEN 1 AND 53)
);

-- Seasons may overlap, but two seasons called "Winter" could not be told apart.
CREATE UNIQUE INDEX season_organisation_name_key ON season (organisation_id, lower(name));
