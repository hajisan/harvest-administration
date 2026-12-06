-- btree_gist lets exclusion constraints combine equality on ids with
-- overlap on date ranges, which the price tables need (ADR-0004).
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE organisation (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name                text NOT NULL,
    organic_cert_number text
);
