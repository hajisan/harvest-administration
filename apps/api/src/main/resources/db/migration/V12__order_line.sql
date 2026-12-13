-- The kitchens' orders: one line is a number of one container of a crop on the week's harvest plan,
-- for a customer and a day (US-BE-01, docs/design/data-model.md). An order is a registration, so a
-- line is never deleted: deleted_at and deleted_by mark it, and every query leaves marked rows out.
-- Harvesting (US-DH-01) and closing a line after weighing (US-VE-04) get their columns in their own
-- stories.

CREATE TABLE order_line (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id      uuid NOT NULL REFERENCES organisation (id),
    harvest_plan_item_id uuid NOT NULL REFERENCES harvest_plan_item (id),
    customer_id          uuid NOT NULL REFERENCES customer (id),
    delivery_date        date NOT NULL,
    -- Quantity as number x container (D5). The container stays when the plan's container changes.
    container_count      int  NOT NULL CHECK (container_count > 0),
    container_id         uuid NOT NULL REFERENCES container (id),
    -- An empty note is stored as NULL, so a note is never blank.
    note                 text CHECK (note IS NULL OR length(note) BETWEEN 1 AND 500),
    entered_by           uuid NOT NULL REFERENCES app_user (id),
    created_at           timestamptz NOT NULL,
    -- The order the lines were entered in, also for lines saved in the same request, so a cell
    -- always shows its lines in the same order.
    entry_order          bigint GENERATED ALWAYS AS IDENTITY,
    deleted_at           timestamptz,
    deleted_by           uuid REFERENCES app_user (id),
    CONSTRAINT order_line_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- The order page reads a week's lines per plan item, and the harvest plan asks whether an item has any.
CREATE INDEX order_line_item ON order_line (harvest_plan_item_id) WHERE deleted_at IS NULL;
