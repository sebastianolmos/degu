# One increment at a time

[AGENTS.md](../../AGENTS.md) routes the task. [Status](../status.md) records progress. The [roadmap](../planning/README.md) defines acceptance. The user's request establishes scope.

## Temporary plan

For a numbered planning request, use **one local file** at `docs/planning/active.md`. Git ignores it. It persists across sessions in this checkout and can be written in the user's language. During planning, inspect the working tree and the relevant code and tests. Return the full plan in chat and save the same decisions, steps and acceptance criteria in the file. Confirm the path after writing. Skip builds, project edits and implementation. Honor an explicit read-only request.

Use these headings so a later session can open the overview and its block directly.

| Heading | Record once |
|---|---|
| Step NNN · title | ID, branch and base revision, relevant local edits, roadmap reference, proposed or approved scope, next block |
| Experience | Initial scene, concept, controls, expected results and relevant differences by client |
| Scope and decisions | Direct prerequisites verified in code, closest example, public contracts to preserve, smallest missing operation, ownership, exclusions and consequential open choices |
| Block N · outcome | Dependencies, ordered changes by path, affected consumers, observable success, highest-risk failure or regression, required checks, evidence to reuse and what invalidates it |
| Progress | Per block, record pending, in progress, blocked or delivered, tested revision or working-tree context, commands and results, evidence paths and remaining work |

Prefer one block. Split when a contract or risk can be verified independently. Assign each expensive check to the block that stabilizes its inputs. Keep the complete plan through revisions. Update decisions and progress in place, preserving later blocks and earlier evidence. Keep logs and transcripts outside the file.

A proposal grants no authority to implement. A request to implement a named block authorizes that block. Record any user amendments before coding. On resumption, check the ID, decisions, relevant changes since the recorded revision and prerequisite results. A branch switch can leave an ignored file in place. If the plan is missing, recover it from the approved chat or supplied reference. Ask for the missing decision if recovery is ambiguous. Resolve a conflicting live plan before replacing it. Use the same checkout across blocks or transfer the plan explicitly.

## Execution

1. Read the overview and authorized block. Check the step with `python docs/planning/render.py --step 015` using its ID. Verify dependencies against actual symbols and callers. Future roadmap consumers indicate design pressure. Existing consumers and tests establish regression scope.
2. Start with the observable result and highest-risk failure. Reuse an existing operation when it teaches the concept. Explain new public surface or dependencies by the consumer need. Follow [package and host boundaries](../architecture/repository.md#5-dependency-boundaries).
3. Implement, test and correct the approved path. Apply [verification by risk](testing.md#choose-verification-by-risk), including affected prior behavior. Broaden coverage when the diff reaches another contract or consumer. Pause for a concrete incompatibility, material scope change or unresolved decision.
4. Review the diff, new files, errors and public names. Update the [relevant documentation](maintenance.md) and [short status](../status.md) for substantive work. Checkpoint the local plan at each handoff or interruption. Keep the next block pending until requested.

## Completion criteria

- Demonstrate the expected result, safe failure and affected regressions. A DEGU lesson uses two implementations with evidence for Rust native, Rust/Wasm and TypeScript. Apply host-only checks to the relevant host. External P/N milestones follow their separate [contracts](../planning/consumers.md).
- Record implementation, automated results and manual acceptance separately. Note failed, blocked or inapplicable checks with reasons. Record an observed visual result only with matching evidence or developer confirmation. Advance the last verified step only once its required evidence is complete.
- Keep the tree free of generated output, credentials and unlicensed assets in tracked changes. Check the relevant tests, controls, instructions and contracts agree.
- After the final block passes its applicable automated checks, put durable outcomes and evidence references in status and transfer outstanding manual actions to [pending checks](../verification/pending.md). Then remove only the matching `docs/planning/active.md`. A manual handoff ends the implementation session. Keep a blocked or incomplete plan available for recovery. On explicit cancellation, retire the matching file. Keep no archive of temporary plans.

## Chat handoff

Briefly explain the result and new Rust or graphics concepts. Report the block, actual checks and results, reused evidence, gaps and next authorized action. Include exact launch commands from the repo root, controls, expected outcome and a short manual checklist or its direct link when applicable. Keep detailed logs local.

## Evidence and continuity

For each relevant client, tie evidence to its inputs, command or manual action, environment and observed outcome. When resuming, check changes to the source, tests, features, tools and artifacts it covers. Reuse valid evidence and rerun invalidated checks. Link long records from commits, PRs or test artifacts. Replace obsolete status entries and remove confirmed manual items after recording the result.

## Planning utilities

Run `python docs/planning/render.py --check` to validate the generated views. After an intentional change to `docs/planning/plan.json` or its generator, regenerate with `python docs/planning/render.py`, review the diff and check again.
