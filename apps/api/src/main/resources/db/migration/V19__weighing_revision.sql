-- Correcting and deleting a weighing with its history (US-VE-02, BR-10, docs/design/data-model.md).
-- A weighing is a registration the organic inspection relies on, so it is never removed: a deleted
-- weighing is marked with who and when, stops counting, and can be restored.

ALTER TABLE weighing
    ADD COLUMN deleted_at timestamptz,
    ADD COLUMN deleted_by uuid REFERENCES app_user (id),
    ADD CONSTRAINT weighing_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL));

-- Every change to a weighing after it was registered: a correction or a new price (UPDATE, with the
-- values before and after), a deletion (DELETE) or a restore (RESTORE). Who registered the weighing
-- and when is on the weighing itself, so there is no row for its creation.
CREATE TABLE weighing_revision (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- The order the changes were made in, also when two have the same time.
    seq             bigint GENERATED ALWAYS AS IDENTITY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    weighing_id     uuid NOT NULL REFERENCES weighing (id),
    change_type     text NOT NULL CHECK (change_type IN ('UPDATE', 'DELETE', 'RESTORE')),
    old_values      jsonb,
    new_values      jsonb,
    changed_by      uuid NOT NULL REFERENCES app_user (id),
    changed_at      timestamptz NOT NULL,
    CONSTRAINT weighing_revision_values CHECK (
        (change_type = 'UPDATE' AND old_values IS NOT NULL AND new_values IS NOT NULL)
        OR (change_type <> 'UPDATE' AND old_values IS NULL AND new_values IS NULL))
);

-- The history of one weighing is read in order.
CREATE INDEX weighing_revision_weighing ON weighing_revision (weighing_id, seq);
