# 4. Database: PostgreSQL

- Status: Accepted
- Date: 2026-12-04

## Context

The data is relational: organisations, crops, plant families, customers, containers, prices, weighings and monthly statements. The documentation must support the organic inspection at least as well as the current spreadsheet.

A key business rule is that a price for a crop (and possibly a customer) is valid for a period, and two prices for the same crop and customer must never overlap. In the current spreadsheet this rule is hard to keep, and the same crop has had several prices.

The larger application is expected to include field planning (fields, sections, beds, crop plans per bed and week, crop rotation by plant family), which is even more relational. A bed must not hold two crops in the same weeks unless intended, which is the same kind of rule as the prices.

## Decision

PostgreSQL is the database for the application.

- Validity periods are stored as range types (`daterange`), and non-overlapping periods are enforced with exclusion constraints in the database.
- Money is stored as `numeric`, weights as integer grams.
- Schema changes are made only through Flyway migrations.
- Data that genuinely varies between organisations can be stored in `jsonb` columns where it makes sense, but the core model stays relational.

## Alternatives considered

- **MySQL / MariaDB:** no range types or exclusion constraints, so the overlap rule would live only in application code. DDL is not transactional, so a failed migration can leave the schema half-changed.
- **SQLite:** not suited for a server with several concurrent users and several clients.
- **MongoDB:** the domain is relational. Flexibility per organisation is covered by `jsonb`.

## Consequences

- The database itself guarantees that there is only one valid price at a time. This holds even if the application has a bug or two requests save at the same time.
- Failed migrations roll back completely.
- The free licence and absence of a single vendor owner fit a possible multi-farm product.
- Range types and exclusion constraints are PostgreSQL-specific, so the database is harder to swap later. That is accepted.
