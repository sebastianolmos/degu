# 10. Documentation and maintenance

```mermaid
flowchart TD
    Entry[AGENTS.md] --> Vision & Architecture & Roadmap & Guides
    Architecture --> ADRs
    Roadmap --> Capabilities & ActiveStep
    ActiveStep --> Implementation --> Evidence
```

Start with [AGENTS.md](../../AGENTS.md) and [current state](../status.md). See [workflow](workflow.md) for scope, evidence and handoff.

Keep one canonical location for each kind of information. Link to it from related documents. Reserve the root [README](../../README.md) for the project overview and shared entry points. Update it when the general user experience, installation paths, supported platforms, entry points or other relevant public information changes. Put setup procedures in the [setup guide](setup.md) and reusable checks in the [verification guide](testing.md).

| Owner | What to update |
|---|---|
| Vision and conventions | Goals, scope, units and observable conventions |
| Planning data | Changes to planned acceptance, role, prerequisites, tags or consumer links. Regenerate both views when the plan changes. |
| Public contracts and rustdoc/TSDoc | Changes to public semantics, ownership, errors, async cancellation, usage or migration |
| API examples and design sketches | Runnable consumer paths and explicitly provisional API proposals |
| Verification guide | Shared commands, verification policy, and diagnostics that apply across examples |
| Example checklist and affected tests | Observable outcomes, failure handling, and compatibility regressions for that example |
| Architecture and decision records | Changes to architectural decisions or internal invariants and the rationale for them |
| [Runtime catalog](../../demos/shared/catalog.json) and gallery registries | Stable keys, clients, order and executable mounts |
| [Status](../status.md) and [open checks](../verification/pending.md) | Replace the current summary and link durable evidence. Track remaining manual actions separately. |
| Future package READMEs and changelog | Tested installation, minimum requirements, changes and migration examples |

Write code, comments, commits and definitive documentation in English. Keep learning notes near the implementation or gallery. Preserve earlier runnable examples. The [temporary plan](workflow.md#temporary-plan) is local to one checkout. Keep its progress out of the generated roadmap.

Add a section to the [shared verification guide](testing.md) only when a
shared rule, command, or diagnostic changes. Link new checklists from the
[example index](../../demos/README.md) to `demos/checklists/<scene-key>.md`.
Describe the actions and observable outcomes that exercise acceptance.
Link to the relevant tests and shared setup. Rotate [status](../status.md)
at handoff and link historical evidence in a commit, PR or test artifact.

Update the affected capability when public behavior changes. As a family grows,
keep the contract, errors and usage together on a focused page such as
[textures](../api/textures.md). Preserve existing anchors in the [contract](../api/contract.md)
and [examples](../api/examples.md) as links to that page. Mark planned behavior
and keep provisional signatures in [design sketches](../api/design-sketches.md).

Review public changes across both interfaces, negative tests, old consumers, capability requirements and documentation. Compile documentation examples once real signatures exist. Check local links and isolate toolchain upgrades from feature changes. Record before/after measurements for performance claims. Keep package setup commands provisional until verified in a clean environment.

Record a decision when reversing it would affect users, multiple packages or historical behavior. Include status, context, alternatives, decision, consequences and affected checks. Supersede rather than silently rewriting history. See [accepted decisions](../decisions/README.md).
