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
| Public behavior | docs/api/contract.md. Examples are uncompiled sketches. |
| Ownership or drawing | docs/architecture/resources.md or rendering.md |
| Verification or handoff | docs/development/testing.md or workflow.md |
| Changing a prior choice | Relevant record in docs/decisions/README.md |

## Work within the request

State the observable result, existing contract to reuse and highest-risk check. Keep one active increment. A prerequisite is evidence to inspect, not permission to implement the whole roadmap. A planning request ends with the plan. For implementation, proceed within the authorized scope. Flag incompatible requirements with a concrete case before changing a public contract.

Use one Rust example for native and Rust/Wasm, plus an independent TypeScript example using the public facade. Share data and WGSL. Preserve old examples. Add abstractions only for a demonstrated need. Use English for repository content. Follow the user's language in conversation.

## Finish honestly

Review the diff. Verify the interaction, highest-risk failure and affected earlier behavior. Distinguish passing, failing and pending evidence per client. Compilation alone cannot demonstrate rendering. For ongoing implementation, update the compact handoff in docs/status.md. Follow [completion criteria](docs/development/workflow.md) when closing a step. Report changes, how to reproduce, actual checks and outstanding items. Do not advance, publish or push without authorization.
