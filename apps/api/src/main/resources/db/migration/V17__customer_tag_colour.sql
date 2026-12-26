-- Every customer has a tag colour from the fixed palette of eight in the design system's
-- CustomerTag (US-MD-07, BR-14). The tag shows the first letter of the name in that colour, so
-- only the colour is stored.

ALTER TABLE customer
    ADD COLUMN tag_colour text
        CHECK (tag_colour IN ('BLAABAER', 'KOBBER', 'HINDBAER', 'FJORD', 'LYNG', 'MULD', 'HIMMEL', 'SOLSIKKE'));

-- Existing customers get the palette's colours in order, active customers first, so no two active
-- customers share one. The table records no creation time and the ids are random, so the order of
-- creation cannot be recovered. Invoiced customers come first, then the name decides the order, but
-- only for this one fill: from now on the colour is chosen or the first free one is given.
-- Archived customers occupy no colour, so they continue the palette from the start and may share.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM customer WHERE NOT archived GROUP BY organisation_id HAVING count(*) > 8
    ) THEN
        RAISE EXCEPTION 'An organisation has more than eight active customers. Archive some before migrating (US-MD-07).';
    END IF;
END
$$;

WITH palette (tag_colour, position) AS (
    VALUES ('BLAABAER', 0), ('KOBBER', 1), ('HINDBAER', 2), ('FJORD', 3),
           ('LYNG', 4), ('MULD', 5), ('HIMMEL', 6), ('SOLSIKKE', 7)
),
ordered AS (
    SELECT id,
           row_number() OVER (
               PARTITION BY organisation_id, archived
               ORDER BY invoiced DESC, lower(name), id
           ) - 1 AS position
    FROM customer
)
UPDATE customer
SET tag_colour = palette.tag_colour
FROM ordered
JOIN palette ON palette.position = ordered.position % 8
WHERE customer.id = ordered.id;

ALTER TABLE customer ALTER COLUMN tag_colour SET NOT NULL;

-- At most one active customer per colour. With eight colours, this also limits an organisation to
-- eight active customers, also when two administrators save at the same moment.
CREATE UNIQUE INDEX customer_organisation_tag_colour_key ON customer (organisation_id, tag_colour)
    WHERE NOT archived;
