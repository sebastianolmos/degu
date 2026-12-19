# Working on DEGU

DEGU is a cross-platform Rust and wgpu rendering library. Teach graphics through manipulable examples, preserve compatibility for external consumers and let portfolio visitors try the work in a browser. Keep the lesson visible in both languages. Application rules, physics and content belong to consumers.

## Start small

1. Read [current state](docs/status.md) and the user's request. Inspect the working tree with `git status --short`. Preserve unrelated changes. The active brief lives in the status file or in the task it links.
2. For a numbered step run `python docs/planning/render.py --step 001` from the root, replacing 001 with its three-digit ID. This only reads the plan. Without Python, find that row in docs/planning/roadmap.md and its code in docs/planning/capabilities.md.
3. Inspect the closest working example and the relevant section below. Load extra material only for a concrete question. Do not bulk-read the plan, generated tables, decision history or past work logs.

| Question | Read selectively |
|---|---|
| Scope or unfamiliar term | docs/vision.md or docs/conventions.md |
| Package boundary or platform | docs/architecture/repository.md or web.md in the same directory |
| Public behavior | Relevant section of the [contract](docs/api/contract.md). Prefer [runnable scenes and current usage](docs/api/examples.md) when checking existing APIs. |
| Ownership or drawing | docs/architecture/resources.md or rendering.md |
| Shared verification or handoff | Relevant section of [testing](docs/development/testing.md) or [workflow](docs/development/workflow.md) |
| Example verification | Open only the active lesson's checklist from [current state](docs/status.md) or the [example index](demos/README.md) |
| Changing a prior choice | Relevant record in docs/decisions/README.md |

## Work within the request

Default to one roadmap increment per implementation request. State the observable result, existing contract to reuse and highest-risk check. Use prerequisites to guide inspection. A planning request ends with the plan. For an authorized implementation, follow the [execution workflow](docs/development/workflow.md#execution). Flag incompatible requirements with a concrete case before changing a public contract.

Use one Rust example for native and Rust/Wasm, plus an independent TypeScript example using the public facade. Share data and WGSL. Preserve old examples. Add abstractions only for a demonstrated need. Use English for repository content. Follow the user's language in conversation.

When adding or relocating a demo, follow the [lesson authoring checklist](demos/README.md#add-a-lesson).

## Finish honestly

The agent runs automated checks. The developer runs interactive demos and performs manual visual checks by default. Follow the [verification policy](docs/development/testing.md#verification-responsibilities).

Follow the [completion criteria](docs/development/workflow.md#completion-criteria) and [chat handoff](docs/development/workflow.md#chat-handoff). Do not advance, publish or push without authorization.
