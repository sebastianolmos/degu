# One increment at a time

Start with [AGENTS.md](../../AGENTS.md) and [current state](../status.md). The status file records observed progress. The plan owns acceptance. The user's task establishes scope. If these differ, check the working tree, preserve user edits and resolve only the discrepancy blocking the requested action.

## Choose the lightest useful specification

Use one brief in the current issue, the active status section or an existing linked task. For a documentation fix, the request itself can serve as the brief. Record a short design and checklist where the change calls for them. Skip automatic creation of `spec.md`, `plan.md`, `tasks.md` and other per-example planning files. Create a standalone specification only when the user requests one or the task's complexity, duration or cross-cutting scope calls for one. Record a consequential decision once in the [decision log](../decisions/README.md).

| Brief field | What to capture |
|---|---|
| Goal | Step or issue, user action and observable outcome. Link to the canonical acceptance row. |
| Boundary | Existing consumers to preserve, allowed changes and explicit exclusions. |
| Design | Consumer sketch, reused contract, smallest missing operation, ownership and failure behavior. |
| Plan | Ordered edits across the core, adapter, demos and tests where applicable. |
| Verification | Success case, highest-risk negative case, previous behavior and required clients. |
| Handoff | What changed, evidence location, remaining risk and next authorized action. |

## Execution

When the user explicitly requests implementation, analyze, implement, test, correct problems and update the relevant documentation in the same session. Pause for a decision only when an important choice is unresolved, a material incompatibility must be addressed or additional authorization is needed.

1. Query only the active row. Check prerequisites against actual code. A link in the catalog is not proof of completion. Inspect the nearest relevant test and example.
2. Describe how the consumer should use the operation. If a composition suffices, keep it in the demo. Explain any new dependency or public surface by the concrete need.
3. Implement the narrowest complete path using the [example layout and host boundaries](../architecture/repository.md#5-dependency-boundaries). Reuse one demo project per language, including its manifest, configuration, window or canvas setup, Wasm initialization and runner. Examples and validations that explicitly teach independent external consumption may use a self-contained project when the lesson requires it.
4. Build the affected components. Run applicable automated tests, type checks, format checks and static analysis, and fix the errors found. Cover the highest-risk invariant and affected earlier behavior, including direct consumers. Use the relevant section of the [verification guide](testing.md) for shared checks and the active [example checklist](../../demos/README.md) for the developer's handoff.
5. Review the diff, names and public errors. Update the applicable [contracts, tests, API documentation and demo catalog](maintenance.md). Record launch and test commands from the actual project configuration, with their working directory and prerequisites.
6. Update the compact [project status](../status.md) for substantive project work. Stop at the requested boundary.

## Completion criteria

- Acceptance requires evidence of the stated interaction and outcome, safe failure in the negative case and regression coverage where it exists. Record a visual check as passed only with valid automated evidence or explicit confirmation from the developer.
- A DEGU demonstration has two source implementations and evidence for Rust native, Rust/Wasm and TS. Record host-only checks separately. External P/N milestones use their own contracts in separate repositories.
- Track **implementation complete**, **automated verification passed** and **manual verification pending** separately. Mark automated verification passed when all applicable automated checks have run and passed. Record a failing check as failed. For pending checks, identify the gap and smallest reproduction. Give a reason for any inapplicable check.
- Public behavior, learning notes, controls and relevant tests agree. A breaking change follows the compatibility policy.
- Inspect tracked and new files with Git. Preserve unrelated changes. No credentials, generated build directories or unlicensed assets in the change.
- A completed step has all required evidence. Keep the last verified step unchanged until the evidence is complete. Record any regression or implementation blocker. When only the developer's manual checks remain, hand off the completed implementation with those checks pending and end the task without waiting or trying to perform them. Record explicit confirmation when the developer provides it, including with a request for the next increment.

## Chat handoff

After implementation, explain what changed and the Rust or graphics concepts needed to understand it. Keep the explanation proportional to the change. Give the exact commands to run from the repository root, interaction instructions where applicable, the expected visual result and a short manual checklist. List the automated checks actually run and their results. Report implementation, automated verification and manual verification status separately.

## Evidence and continuity

Use a short record per relevant client in the brief or PR. Include revision or working-tree context, command or manual action, environment, expected and observed outcome, status and evidence path. Keep large images and logs in artifacts. Example of a pending result only:

> Rust/Wasm · build passed locally · browser lacks an adapter · successful clear and resize pending on WebGPU hardware. The missing-adapter diagnostic passed separately.

Keep the [status page](../status.md) operational and rotating. Record the last verified step, active work, relevant results, risks, blockers and next action. Replace obsolete entries and link to detailed historical evidence in PRs, issues, commits or test artifacts. Record implementation progress here and use the [documentation ownership guide](maintenance.md) to decide which other documents need updates. Check for changes since the handoff before resuming. Never infer completion from step numbering.

## Planning utilities

From the repository root, with Python 3.10+:

- `python docs/planning/render.py --step 003` prints the indexed-quad brief without writes.
- `python docs/planning/render.py --check` verifies the two generated views.
- `python docs/planning/render.py` regenerates those views after an intentional plan edit. Review the resulting diff.

The first two commands do not invoke a GPU. Future build and launch procedures must be verified against actual manifests. For another coding assistant, explicitly ask it to read the root AGENTS.md and docs/status.md when automatic discovery is uncertain. Keep one instruction source.
