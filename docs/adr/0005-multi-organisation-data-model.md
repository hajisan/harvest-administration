# 5. Data model principles: organisations, plant families and seasons

- Status: Accepted
- Date: 2026-12-04

## Context

The MVP serves one market garden, but a second small-scale farm has expressed needs for field planning, so a platform for several farms is a realistic direction. Adding a tenant concept to an existing data model later is costly.

Both farms work in week numbers. One filters its harvest plan by plant family, the other colour-codes and rotates crops by plant family. Seasons and their periods differ from farm to farm.

## Decision

1. **Organisation from the start.** All business data belongs to an organisation (a farm), even though the MVP has only one. Every query is scoped to the user's organisation.
2. **Plant family is an entity.** Crops belong to a plant family. Crop and plant family are shared master data for harvest registration now and field planning later.
3. **Seasons are defined per organisation.** Each organisation defines its own seasons and their periods. A season may span the turn of the year (winter).
4. **Dates are stored as dates.** Week numbers (ISO 8601) are a way to display and enter periods, not the storage format.

## Consequences

- Moving to several farms does not require a data migration of the core tables.
- Every table and query must carry the organisation, and tests must check that one organisation cannot see another's data.
- Seasons spanning the year boundary need explicit handling and tests.
- Prices have their own validity periods (ADR-0004). Seasons are used for grouping and defaults, not as the only source of price periods.
