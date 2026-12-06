# 1. Record architecture decisions

- Status: Accepted
- Date: 2026-12-04

## Context

The project is built by one developer, largely through agentic development with an AI coding agent. Decisions about the architecture need to be visible and reviewable later, both for the developer, for the agent (which reads the repository for context) and for anyone evaluating the project.

## Decision

Architecturally significant decisions are recorded as Architecture Decision Records (ADRs) in `docs/adr/`, using the format described by Michael Nygard: Status, Context, Decision and Consequences.

- Files are numbered and never renumbered: `NNNN-short-title.md`.
- An accepted ADR is not rewritten. If a decision changes, a new ADR supersedes it, and the old one is marked `Superseded by ADR-NNNN`.
- ADRs are public. They contain no real prices, quantities, personal names or other confidential information about the case company.

## Consequences

- The reasoning behind the stack and the data model is available next to the code.
- The agent can be pointed to the ADRs, so it works within decisions that are already made.
- Writing an ADR takes a little time for every significant decision.
