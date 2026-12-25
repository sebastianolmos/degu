# Using the learning plan

## Work on one increment

1. Read [current state](../status.md) to find the active work and pending checks.
2. From the repository root, run `python docs/planning/render.py --step 008`
   with the requested three-digit ID. This read-only lookup shows acceptance,
   direct prerequisites, direct consumers, and any prior milestone checks.
3. Confirm each relevant prerequisite in its implementation and nearest test.
   Use the direct consumer list to guide a search for existing callers.
4. Keep one local `docs/planning/active.md` for the current numbered plan.
   See the [temporary plan protocol](../development/workflow.md#temporary-plan)
   for planning, resumption and retirement. The [catalog](../../demos/shared/catalog.json)
   supplies the available scene keys and clients.

The plan describes expected behavior. Evidence in the status, code, and tests
establishes what is available today. If Python is unavailable, find the
requested row in the roadmap and its code in the capability index.

## Explore the full plan

Browse the [learning path](roadmap.md) to compare the 12 phases and 128
positions. Search the [capability index](capabilities.md) by code for
dependencies, source references, and the 96-step crosswalk. A direct requirement
identifies work the exercise depends on. Applications can use the corresponding
capability independently of that demonstration and its UI.

| Role | Meaning | Acceptance |
|---|---|---|
| D · 63 | Candidate graphics capability | Exercise the smallest reusable operation. Inclusion here does not guarantee a new public API. |
| H · 15 | Host integration or adapter | Check lifecycle or interoperability in the relevant environment. |
| E · 40 | Technique assembled in example code | Keep the algorithm visible. |
| P · 8 | External port | Compare the declared reference behavior. |
| N · 2 | New external application | Check parameters and outputs. |

Each internal step has a Rust and TS teaching path, with Rust also running in the browser. Share assets, WGSL, inputs and expected outcomes. Keep instructional geometry generation visible in both languages. A host-specific check such as page scroll applies only to that host. Multiple steps may share a scene. A port lives elsewhere, may choose its own client and becomes eligible once its checks pass. Independent branches can proceed.

## First boundary

001 delivers configurable clear color in a desktop window and a canvas through both web clients. Include resize, zero-size suspension, recovery and missing-adapter diagnostics. Keep the host loop minimal. 002 adds vertices and the first color shader. 003 adds indices and a semantic registry. 004 derives lines from triangle edges. 005 reuses 003 in clean packaged consumers. A distribution rehearsal does not authorize publication.

## Maintenance

[plan.json](plan.json) owns the ordered rows, English acceptance text, tags and links. Use an existing row as written when implementing it. After changing the plan or its generator, run `python docs/planning/render.py` from the root, review both generated views, then run `python docs/planning/render.py --check` with Python 3.10+. Review baseline counts in the script when deliberately expanding scope. Keep evidence in [status](../status.md) and linked records.

Each row lists immediate motivations. The historical index also covers preparatory work, so it need not be the exact inverse of those labels. The legacy table maps earlier positions to current steps. Numeric identifiers are strings with leading zeros. Tags are additive filters. Initial capture in 110 is preprocessing, repeated capture in 111 is a pass and wireframe is geometry inspection.

## Evidence map

G1–24 refer to grafica at 49ae2d7. C1–18 refer to cgraphics_cpp at 81c1985. L1–25 refer to LearnOpenGL at a545a70. A1–5 cover water and teaching sessions 3, 5, 8 and 11. X labels the original additional exercises. P and N are in [consumer contracts](consumers.md). N1 referred to existing ports. Prefix local audit identifiers by consumer when ambiguous. P1.A1 is distinct from A1.

The design derives from recorded audits. Reproduction of the originals is unverified here. C17 is incomplete. Use L14 for additional cascade evidence and check 8.guest/2021/2.csm. C11's limited point projection and L15's six-face shadows are distinct. G15 and L9 can use expansion and normal segments without a geometry shader. C18 can use converted assets. A1 changes UV only. A2 uses Hermite and Bézier with circle contacts. A3 and A4 use OFF, A4 uses an atlas sky and A5 returns to one light. Preserve 061 as a regression.
