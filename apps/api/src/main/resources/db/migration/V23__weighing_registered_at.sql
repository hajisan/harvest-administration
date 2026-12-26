-- When the gardener made the weighing on the device (US-OF-02, docs/design/data-model.md). Without a
-- connection the device keeps it and sends it later, so it can be earlier than created_at, which is
-- still the server's own time. The rule that a weighing is for today or yesterday is counted from it.

ALTER TABLE weighing
    ADD COLUMN registered_at timestamptz;

-- Until now every weighing was sent when it was made.
UPDATE weighing SET registered_at = created_at;

ALTER TABLE weighing
    ALTER COLUMN registered_at SET DEFAULT now(),
    ALTER COLUMN registered_at SET NOT NULL;
