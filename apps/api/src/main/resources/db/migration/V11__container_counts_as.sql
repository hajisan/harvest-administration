-- A container can count as a fraction of another container, e.g. "Half crate" as 1/2 "Crate"
-- (US-BE-01 AC14, D9 in docs/design/data-model.md). What is left to order converts order lines to
-- the plan's container with it. The fraction is stored exactly as numerator and denominator, so
-- 3 x 1/3 crate is exactly 1 crate. The three columns are set together or not at all.
-- The container pointed at is in the same organisation and points at no third container, so there
-- is one level. The API checks both, because a CHECK cannot look at another row.

ALTER TABLE container
    ADD COLUMN counts_as_container_id  uuid REFERENCES container (id),
    ADD COLUMN counts_as_numerator     int CHECK (counts_as_numerator BETWEEN 1 AND 99),
    ADD COLUMN counts_as_denominator   int CHECK (counts_as_denominator BETWEEN 1 AND 99),
    ADD CONSTRAINT container_counts_as_together
        CHECK ((counts_as_container_id IS NULL) = (counts_as_numerator IS NULL)
               AND (counts_as_container_id IS NULL) = (counts_as_denominator IS NULL)),
    ADD CONSTRAINT container_counts_as_not_itself
        CHECK (counts_as_container_id <> id);
