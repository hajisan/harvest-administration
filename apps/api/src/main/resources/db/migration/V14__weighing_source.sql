-- Where a weighing comes from: the scale in Vejning or the farm's spreadsheet (US-IM-01,
-- docs/design/data-model.md). Existing weighings were all registered at the scale.

ALTER TABLE weighing
    ADD COLUMN source text NOT NULL DEFAULT 'SCALE' CHECK (source IN ('SCALE', 'SPREADSHEET'));

-- A week sheet has one cell per crop, customer and day, so the import creates at most one weighing
-- for each. Running the import again finds the weighing instead of creating a duplicate (AC5).
CREATE UNIQUE INDEX weighing_spreadsheet_cell_key
    ON weighing (organisation_id, customer_id, crop_id, weighed_on)
    WHERE source = 'SPREADSHEET';
