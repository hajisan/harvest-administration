-- A weighing is saved once, also when the connection drops after the server saved it but before the
-- answer reached the device (US-OF-01, docs/design/data-model.md). The web app makes a key for each
-- entry and sends the same key when the gardener saves again. A weighing with the key is found
-- instead of a second one being created. Imported weighings have no key.

ALTER TABLE weighing
    ADD COLUMN idempotency_key uuid;

-- One weighing per key in an organisation. The key is looked up within the organisation, so a key
-- sent in another organisation never finds this one.
CREATE UNIQUE INDEX weighing_idempotency_key
    ON weighing (organisation_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
