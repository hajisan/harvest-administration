-- Users and their roles (ADR-0006, docs/design/data-model.md).
-- customer_id (the customer a KITCHEN user orders for) is added together with the customer table.

CREATE TABLE app_user (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id      uuid NOT NULL REFERENCES organisation (id),
    name                 text NOT NULL,
    email                text NOT NULL,
    password_hash        text NOT NULL,
    must_change_password boolean NOT NULL DEFAULT false,
    active               boolean NOT NULL DEFAULT true
);

-- Users log in with their e-mail, so it must be unique regardless of letter case.
CREATE UNIQUE INDEX app_user_email_key ON app_user (lower(email));
CREATE INDEX app_user_organisation_id_idx ON app_user (organisation_id);

CREATE TABLE user_role (
    user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE CASCADE,
    role    text NOT NULL CHECK (role IN ('GARDENER', 'KITCHEN', 'ADMIN')),
    PRIMARY KEY (user_id, role)
);
