# 10. Documentation and maintenance

```mermaid
flowchart TD
    Entry[AGENTS.md] --> Vision & Architecture & Roadmap & Guides
    Architecture --> ADRs
    Roadmap --> Capabilities & ActiveStep
    ActiveStep --> Implementation --> Evidence
```

Start with [AGENTS.md](../../AGENTS.md) and [current state](../status.md). See [workflow](workflow.md) for scope, evidence and handoff.

| Owner | What to update |
|---|---|
| Vision and conventions | Goals, scope, units and observable conventions |
| Planning data | Acceptance, role, prerequisites, tags and consumer links. Regenerate both views. |
| Public contracts and future rustdoc/TSDoc | Semantics, ownership, errors, async cancellation, usage and migration |
| Verification guide and affected tests | Interaction, failure handling and compatibility evidence |
| Architecture and decision records | Internal invariants, rationale and trade-offs for consequential changes |
| Future runtime catalog and gallery | Stable keys, actual modules, controls, asset locations and demonstrated support |
| Future package READMEs and changelog | Tested installation, minimum requirements, changes and migration examples |

Write code, comments, commits and definitive documentation in English. Use the existing documentation and catalog to make each example's objective, prerequisites, expected result, controls and Rust and TS sources easy to find. Add concise experiments, inspection tips and references where they help. For indexed-quad, ask the reader to swap diagonals, remove a triangle, change winding and try an invalid index. Preserve earlier runnable examples.

Review public changes across both interfaces, negative tests, old consumers, capability requirements and documentation. Compile documentation examples once real signatures exist. Check local links and isolate toolchain upgrades from feature changes. Record before/after measurements for performance claims. Keep package setup commands provisional until verified in a clean environment.

Record a decision when reversing it would affect users, multiple packages or historical behavior. Include status, context, alternatives, decision, consequences and affected checks. Supersede rather than silently rewriting history. See [accepted decisions](../decisions/README.md).
