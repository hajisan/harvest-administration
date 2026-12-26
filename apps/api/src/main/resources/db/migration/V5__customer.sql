-- Customers the garden delivers to, and the customer a KITCHEN user orders for (US-MD-02,
-- docs/design/data-model.md). Customers are never deleted: they are archived, so weighings,
-- prices and statements keep pointing at them.

CREATE TABLE customer (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    name            text NOT NULL CHECK (length(btrim(name)) > 0),
    -- Only invoiced customers get a monthly statement (US-MO-01).
    invoiced        boolean NOT NULL,
    archived        boolean NOT NULL DEFAULT false
);

-- Two customers called "Restaurant A" would be indistinguishable when weighing.
CREATE UNIQUE INDEX customer_organisation_name_key ON customer (organisation_id, lower(name));

-- Only users with the KITCHEN role are linked. The API keeps that rule, because the roles are
-- rows in user_role and a check constraint cannot see them.
ALTER TABLE app_user ADD COLUMN customer_id uuid REFERENCES customer (id);

CREATE INDEX app_user_customer_id_idx ON app_user (customer_id);
