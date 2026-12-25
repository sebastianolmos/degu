# Working on DEGU

DEGU teaches graphics through Rust and wgpu. Keep the operation visible in both languages. Reusable rendering belongs in the library. Demos and applications own lesson logic, physics and content. Use English for tracked content and the user's language in chat.

## Start with the requested outcome

Check `git status --short` and [current state](docs/status.md). Preserve unrelated edits. For numbered work use `python docs/planning/render.py --step 015` with the requested ID. Without Python, find that row in `docs/planning/roadmap.md` and its code in `docs/planning/capabilities.md`.

- **Plan a step.** Check the closest working example, direct prerequisites and highest-risk behavior. Return the complete plan in chat and save it to `docs/planning/active.md` following the [temporary plan protocol](docs/development/workflow.md#temporary-plan). This is the only planning write and is omitted for explicit read-only requests. Stop for review.
- **Implement a planned block.** Open `docs/planning/active.md`, verify the ID, approved scope and previous evidence against the tree, then execute only the requested block. Update the same plan at handoff and retire it at final delivery. Follow [execution and closure](docs/development/workflow.md#execution).
- **Direct fix or maintenance.** Use the request as the brief. Keep unrelated active work intact.

Read a section, symbol or nearby test to answer a specific question. Expand on a missing prerequisite, changed contract, affected caller or failing check. Keep full logs, generated tables and historical records out of routine context.

| Question | Entry point |
|---|---|
| Existing behavior and usage | [Contract](docs/api/contract.md) and [examples](docs/api/examples.md) for the capability |
| Scope and terms | [Vision](docs/vision.md) or [conventions](docs/conventions.md) |
| Responsibility and platform | [Repository](docs/architecture/repository.md), [web](docs/architecture/web.md), [resources](docs/architecture/resources.md) or [rendering](docs/architecture/rendering.md) |
| Adding or moving a demo | [Authoring checklist](demos/README.md#add-a-lesson) and the relevant lesson |
| Revisiting a decision | Matching [decision record](docs/decisions/README.md) |

Use one Rust scene for native and Wasm, and an independent TypeScript scene using the public facade. Share data and WGSL. Preserve older consumers. Raise incompatible requirements with a concrete case before changing a contract.

Choose [checks by risk](docs/development/testing.md#choose-verification-by-risk). The agent runs automated checks. Interactive and manual visual checks belong to the developer by default. Follow the [handoff](docs/development/workflow.md#chat-handoff). Advance, commit, push or publish only with authorization.
