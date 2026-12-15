-- Weighing what was harvested today (US-VE-04, docs/design/data-model.md). A weighing can be made
-- against the kitchen's order line it weighs. Without one it is a direct registration (US-VE-01 AC6)
-- or a weighing imported from the spreadsheet (US-IM-01).

ALTER TABLE weighing
    ADD COLUMN order_line_id uuid REFERENCES order_line (id);

-- Vejning reads the weighings of the day's lines, and today's harvest asks whether a line has any.
CREATE INDEX weighing_order_line ON weighing (order_line_id) WHERE order_line_id IS NOT NULL;

-- The gardener closes a partly weighed line when less was harvested than ordered, so it counts as
-- weighed. Undoing it clears both.
ALTER TABLE order_line
    ADD COLUMN closed_at timestamptz,
    ADD COLUMN closed_by uuid REFERENCES app_user (id),
    ADD CONSTRAINT order_line_closed_pair CHECK ((closed_at IS NULL) = (closed_by IS NULL));
