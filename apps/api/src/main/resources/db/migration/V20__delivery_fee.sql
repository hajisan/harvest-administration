-- The delivery fee (US-PR-07, D6 in docs/design/data-model.md). The gardener marks the day a
-- customer's produce was driven out, and the monthly statement charges one fee per such day. The
-- amount is not stored on the fee: it is looked up in the rate valid on the delivery day, so a rate
-- from a date applies to every delivery from that date, also to fees set before the rate was saved.

-- Only customers with the switch get a fee: Vejning shows no switch for the others, and the
-- statement shows no delivery days for them. Existing customers start without it.
ALTER TABLE customer ADD COLUMN delivery_fee_applies boolean NOT NULL DEFAULT false;

-- The fee's amount from a date until the next rate starts. Rates are never deleted, so a fee that
-- was set with a rate keeps having one.
CREATE TABLE delivery_fee_rate (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    valid_from      date NOT NULL,
    amount          numeric(10, 2) NOT NULL CHECK (amount >= 0),
    CONSTRAINT delivery_fee_rate_organisation_valid_from_key UNIQUE (organisation_id, valid_from)
);

-- One fee per customer and day. A registration is never removed (retention): removing the fee marks
-- the row deleted, and setting it again creates a new row.
CREATE TABLE delivery_fee (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    customer_id     uuid NOT NULL REFERENCES customer (id),
    delivered_on    date NOT NULL,
    created_by      uuid NOT NULL REFERENCES app_user (id),
    created_at      timestamptz NOT NULL,
    deleted_at      timestamptz,
    deleted_by      uuid REFERENCES app_user (id),
    CONSTRAINT delivery_fee_deleted_pair CHECK ((deleted_at IS NULL) = (deleted_by IS NULL))
);

CREATE UNIQUE INDEX delivery_fee_customer_day_key ON delivery_fee (customer_id, delivered_on)
    WHERE deleted_at IS NULL;

-- The statement and Vejning read the fees of an organisation for a period.
CREATE INDEX delivery_fee_organisation_day ON delivery_fee (organisation_id, delivered_on);
