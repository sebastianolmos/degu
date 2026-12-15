# One increment at a time

Start with [AGENTS.md](../../AGENTS.md) and [current state](../status.md). The status file records observed progress. The plan owns acceptance. The user's task establishes scope. If these differ, check the working tree, preserve user edits and resolve only the discrepancy blocking the requested action.

## Choose the lightest useful specification

For a small step use one brief in the current issue, the active status section or an existing linked task. Pick one home. A documentation fix does not require a demo, spec file or status rewrite. For a cross-package change, record a short design and checklist there. Split out a specification only if the user requests one or the work spans multiple sessions and needs durable detail. Record a consequential decision once in the [decision log](../decisions/README.md).

| Brief field | What to capture |
|---|---|
| Goal | Step or issue, user action and observable outcome. Link to the canonical acceptance row. |
| Boundary | Existing consumers to preserve, allowed changes and explicit exclusions. |
| Design | Consumer sketch, reused contract, smallest missing operation, ownership and failure behavior. |
| Plan | Ordered edits across the core, adapter, demos and tests where applicable. |
| Verification | Success case, highest-risk negative case, previous behavior and required clients. |
| Handoff | What changed, evidence location, remaining risk and next authorized action. |

## Execution

1. Query only the active row. Check prerequisites against actual code. A link in the catalog is not proof of completion. Inspect the nearest relevant test and example.
2. Describe how the consumer should use the operation. If a composition suffices, keep it in the demo. Explain any new dependency or public surface by the concrete need.
3. Implement the narrowest complete path. Keep Rust host wiring separate from shared Rust scene code. Have TS exercise public exports. Keep the instructional algorithm visible in both languages.
4. Test the highest-risk invariant and the visible interaction. Run affected earlier examples, including direct consumers when changing an existing capability. Use the [verification guide](testing.md) for milestones.
5. Review the diff, names, public errors and documentation. Explain how data reaches the screen and who owns changed resources. For a clear-only step explain acquisition, clear, submission and presentation. Record new verified commands with their working directory and prerequisites.
6. Update the handoff for substantive project work. Stop at the requested boundary. A follow-up suggestion does not change the active scope.

## Completion criteria

- The stated interaction and outcome have been observed. The negative case fails safely. A regression check covers earlier work where it exists.
- A DEGU demonstration has two source implementations and evidence for Rust native, Rust/Wasm and TS. Record host-only checks separately. External P/N milestones use their own contracts in separate repositories.
- Applicable format, type, build and test checks have actually run. A missing tool, adapter or browser is pending. Identify the exact gap and smallest reproduction. An executed failing check is a failure. Only mark inapplicable with a reason.
- Public behavior, learning notes, controls and relevant tests agree. A breaking change follows the compatibility policy. Update planning data only when the intended plan changes. The runtime catalog tracks implemented demos when it exists.
- Inspect tracked and new files with Git. Preserve unrelated changes. No credentials, generated build directories or unlicensed assets in the change.
- A completed step has all required evidence. If code exists and any required result remains unknown, label it **verification pending**. If a regression remains, label it **failing**. If progress cannot continue, record the blocker. Keep the last verified step unchanged until the gap closes.

## Evidence and continuity

Use a short record per relevant client in the brief or PR. Include revision or working-tree context, command or manual action, environment, expected and observed outcome, status and evidence path. Keep large images and logs in artifacts. Example of a pending result only:

> Rust/Wasm · build passed locally · browser lacks an adapter · successful clear and resize pending on WebGPU hardware. The missing-adapter diagnostic passed separately.

Maintain a single [status page](../status.md) with last verified step, active brief, current result, evidence links, outstanding failures or blockers and next action. Store historical details in the issue, PR or Git history. Check for changes since the handoff before resuming. Never infer completion from step numbering.

## Planning utilities

From the repository root, with Python 3.10+:

- `python docs/planning/render.py --step 003` prints the indexed-quad brief without writes.
- `python docs/planning/render.py --check` verifies the two generated views.
- `python docs/planning/render.py` regenerates those views after an intentional plan edit. Review the resulting diff.

The first two commands do not invoke a GPU. Future build and launch procedures must be verified against actual manifests. For another coding assistant, explicitly ask it to read the root AGENTS.md and docs/status.md when automatic discovery is uncertain. Keep one instruction source.
