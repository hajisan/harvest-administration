---
name: User story
about: A user story with acceptance criteria and MoSCoW priority
title: "US-XX-NN Title"
labels: user-story
---

**Area:** <Area> · **Priority:** <Must | Should | Could> · **Requirements:** <IDs>
<!-- Optional: · **Depends on:** #NN (US-XX-NN) -->

As a **<role>**,
I want to **<goal>**,
so that **<benefit>**.

**Acceptance criteria**

- [ ] *Given* <context>, *when* <action>, *then* <outcome>.
- [ ] *Given* <context>, *when* <action>, *then* <outcome>.

<!--
Example data must be fictional: no real prices, quantities, farm or personal names.
Also add the story to docs/krav/user-stories.md, set Priority and Area in the project,
and choose the milestone from the priority (Must: MVP for evaluation, Should: Feature freeze, Could: v1.0.0).
-->

### Definition of done

- [ ] All acceptance criteria are met and covered by tests (unit tests for business rules, integration tests for the API).
- [ ] The OpenAPI document is updated, and the generated client in the web app is regenerated.
- [ ] The UI works on Safari on iPad and iPhone and on Chrome on Android: large touch targets, numeric keyboard for numbers, Danish texts and number formats.
- [ ] Only the roles named in the story have access, and access is scoped to the user's organisation.
- [ ] No real prices, quantities or names in code, tests, seed data or docs.
- [ ] CI is green, and the PR is reviewed and merged into `main` with `Closes #NN`.
