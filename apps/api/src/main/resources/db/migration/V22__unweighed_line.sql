-- Lines without a weighing (US-MO-04, docs/design/data-model.md): things that are not weighed,
-- e.g. a bucket of flowers, with a text, a quantity and a price per piece for a customer and a day.
-- The gardener registers them on the day in Vejning, and the administrator adds forgotten ones on
-- the monthly statement. They count in the statement's kr. by quantity × price per piece, never in
-- its kg, and are never part of the harvest record for the organic inspection.
CREATE TABLE unweighed_line (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    customer_id     uuid NOT NULL REFERENCES customer (id),
    -- The day registered on the device, also when it is sent later from the offline queue.
    line_date       date NOT NULL,
    source          text NOT NULL CHECK (source IN ('VEJNING', 'STATEMENT')),
    description     text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 100),
    quantity        int NOT NULL CHECK (quantity >= 1),
    unit_price      numeric(10, 2) NOT NULL CHECK (unit_price >= 0),
    -- The device's key for the entry, so saving again after a lost answer never saves it twice
    -- (US-OF-01). Lines added before keys existed have none.
    idempotency_key uuid,
    created_by      uuid NOT NULL REFERENCES app_user (id),
    created_at      timestamptz NOT NULL,
    changed_by      uuid REFERENCES app_user (id),
    changed_at      timestamptz,
    -- A registration is never removed (retention): removing a line marks it deleted.
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES app_user (id),
    CONSTRAINT unweighed_line_changed_pair CHECK ((changed_at IS NULL) = (changed_by IS NULL)),
    CONSTRAINT unweighed_line_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE UNIQUE INDEX unweighed_line_idempotency_key
    ON unweighed_line (organisation_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Vejning reads the lines of a day, and the statement those of a customer in a month.
CREATE INDEX unweighed_line_organisation_day ON unweighed_line (organisation_id, line_date);
