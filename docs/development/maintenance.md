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
| Public contracts and future rustdoc/TSDoc | Changes to public semantics, ownership, errors, async cancellation, usage or migration |
| Verification guide and affected tests | Interaction, failure handling and compatibility evidence |
| Architecture and decision records | Changes to architectural decisions or internal invariants and the rationale for them |
| Future runtime catalog and gallery | Stable keys, actual modules, controls, asset locations and demonstrated support |
| Future package READMEs and changelog | Tested installation, minimum requirements, changes and migration examples |

Write code, comments, commits and definitive documentation in English. Keep each example's instructions, controls, expected result, learning notes and implementation explanations near its implementation, catalog entry or gallery. Reserve individual example documents for substantial educational or technical needs or explicit requests. Preserve earlier runnable examples.

Review public changes across both interfaces, negative tests, old consumers, capability requirements and documentation. Compile documentation examples once real signatures exist. Check local links and isolate toolchain upgrades from feature changes. Record before/after measurements for performance claims. Keep package setup commands provisional until verified in a clean environment.

Record a decision when reversing it would affect users, multiple packages or historical behavior. Include status, context, alternatives, decision, consequences and affected checks. Supersede rather than silently rewriting history. See [accepted decisions](../decisions/README.md).
