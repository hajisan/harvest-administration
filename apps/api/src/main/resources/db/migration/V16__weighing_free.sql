-- Weighings without a price can be resolved (US-VE-03, BR-05): a weighing that is free on purpose,
-- e.g. a sample, is marked FREE and counts as 0 kr. without a price. A weighing that is still
-- MISSING gets a price when one is created for its day, which changes the price columns of an
-- existing row for the first time.

ALTER TABLE weighing DROP CONSTRAINT weighing_price_status_check;
ALTER TABLE weighing
    ADD CONSTRAINT weighing_price_status_check CHECK (price_status IN ('PRICED', 'MISSING', 'FREE'));

-- The list of missing prices and a new price for a crop both look for the organisation's
-- weighings without a price, which are few.
CREATE INDEX weighing_missing_price ON weighing (organisation_id, crop_id, weighed_on)
    WHERE price_status = 'MISSING';
