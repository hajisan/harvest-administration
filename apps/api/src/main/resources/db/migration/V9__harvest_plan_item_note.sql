-- A note to the kitchens on a crop of the week's harvest plan (US-HL-02 AC6). An empty note is
-- stored as NULL, so a note is never blank.
ALTER TABLE harvest_plan_item
    ADD COLUMN note text CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500);
