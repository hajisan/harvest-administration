-- The week's harvest plan and its items (US-HL-01, docs/design/data-model.md). A plan is a
-- registration, so it is never deleted: deleted_at and deleted_by mark it, and every query leaves
-- marked rows out. Confirmation (US-HL-06), notes (US-HL-02) and reservations (US-HL-05) get their
-- columns in their own stories.

CREATE TABLE harvest_plan (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    -- ISO 8601 week. The week's days are worked out when needed, never stored (ADR-0005).
    iso_year        int NOT NULL,
    iso_week        int NOT NULL CHECK (iso_week BETWEEN 1 AND 53),
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES app_user (id),
    CONSTRAINT harvest_plan_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- One plan per week among those not deleted, so a deleted week can be planned again.
CREATE UNIQUE INDEX harvest_plan_one_per_week
    ON harvest_plan (organisation_id, iso_year, iso_week)
    WHERE deleted_at IS NULL;

CREATE TABLE harvest_plan_item (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    harvest_plan_id uuid NOT NULL REFERENCES harvest_plan (id),
    crop_id         uuid NOT NULL REFERENCES crop (id),
    status          text NOT NULL
        CHECK (status IN ('NEW', 'IN_SEASON', 'LAST_TIME', 'PAUSE', 'FINISHED')),
    -- Quantity as number x container (D5). Both or neither: a paused crop may have none.
    container_count int CHECK (container_count > 0),
    container_id    uuid REFERENCES container (id),
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES app_user (id),
    CONSTRAINT harvest_plan_item_quantity_pair CHECK ((container_count IS NULL) = (container_id IS NULL)),
    CONSTRAINT harvest_plan_item_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

-- A crop is on a week's plan at most once among the items not deleted.
CREATE UNIQUE INDEX harvest_plan_item_one_per_crop
    ON harvest_plan_item (harvest_plan_id, crop_id)
    WHERE deleted_at IS NULL;
