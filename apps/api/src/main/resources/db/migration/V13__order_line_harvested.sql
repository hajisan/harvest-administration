-- Today's harvest (US-DH-01): an order line is marked harvested with when and by whom (D3 in
-- docs/design/data-model.md). Undoing the mark clears both, so the line is Ordered again. The mark
-- stores no quantity: what is weighed is what is invoiced (AC4).

ALTER TABLE order_line
    ADD COLUMN harvested_at timestamptz,
    ADD COLUMN harvested_by uuid REFERENCES app_user (id),
    ADD CONSTRAINT order_line_harvested_pair CHECK ((harvested_at IS NULL) = (harvested_by IS NULL));

-- Today's harvest reads the organisation's lines for one day, and the next day with lines.
CREATE INDEX order_line_organisation_day ON order_line (organisation_id, delivery_date) WHERE deleted_at IS NULL;
