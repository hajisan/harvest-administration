-- A container can count as a fraction of another container, e.g. "Half crate" as 0.5 "Crate"
-- (US-BE-01 AC14, D9 in docs/design/data-model.md). What is left to order converts order lines to
-- the plan's container with it. Both columns are set or neither.
-- The container pointed at is in the same organisation and points at no third container, so there
-- is one level. The API checks both, because a CHECK cannot look at another row.

ALTER TABLE container
    ADD COLUMN counts_as_container_id uuid REFERENCES container (id),
    ADD COLUMN counts_as_fraction     numeric(5, 3) CHECK (counts_as_fraction > 0),
    ADD CONSTRAINT container_counts_as_pair
        CHECK ((counts_as_container_id IS NULL) = (counts_as_fraction IS NULL)),
    ADD CONSTRAINT container_counts_as_not_itself
        CHECK (counts_as_container_id <> id);
