# Vision and scope

DEGU began as a way to relearn computer graphics while learning Rust, revisiting university teaching exercises and earlier graphics projects. The long-term test is whether someone can open a portfolio demo, change a parameter, see its effect and follow the corresponding code in their own language.

## Three goals and their trade-offs

| Goal | Design consequence | Evidence |
|---|---|---|
| Educational | Expose the operation being taught. A curve lesson should show sampling and triangulation even if a convenience primitive exists. | Change one variable, predict the result and inspect it in Rust and TS. |
| Technological | Keep reusable rendering mechanisms independent of the gallery and project rules. Preserve the short path as advanced controls arrive. | A clean consumer uses the public package and an older consumer still works. |
| Professional | Let visitors experience work in the browser without a Rust toolchain. Make engineering claims reproducible. | A production build runs below a URL prefix, reports unsupported features clearly and releases resources on departure. |

The public library provides geometry submission, resource sharing, transforms, materials, cameras, inspection and progressively more control over passes and compute. The gallery teaches. A host owns its window or canvas integration, file acquisition, navigation and application lifecycle. An external project owns its content, state and rules.

## Where a feature belongs

1. State the smallest observable behavior. A visible circle around a colliding sprite needs an overlay supplied with a center and radius.
2. Identify who owns the facts. The application knows which collider counts. DEGU can draw it without deciding contact, friction or damage.
3. Build the current exercise with existing operations where practical. Expose a reusable primitive when it removes repeated graphics work while leaving the lesson visible.
4. Check the simple consumer again. A user drawing a triangle should not have to configure a camera graph, a physics world or a postprocessing pipeline.
5. If a future optimization would change behavior, measure a representative workload and preserve a comparison path before adopting it.

For Conway, provide ordered compute and GPU-visible state while the example owns the cellular rule. For a shell viewer, provide dynamic mesh replacement while the consumer owns the parametric equation. For Sea Animation, provide shader parameters and transforms while the application samples the surface for the boat.

## Learning and fidelity

An educational demo may change assets and composition freely when it still isolates the intended behavior. An external port targets reference fidelity within its declared scope. Document intentional corrections separately so an improvement cannot conceal a regression. New applications are assessed by their own controls and expected outcomes. Keep external applications outside the DEGU repository. Independent browser ports can share the `degu-ports` monorepo, with each app owning its content, state, and rules.

English is the repository language. A bilingual educational gallery can follow once the English material is usable. Brand spelling is DEGU, project name is degu. “Engine” in the acronym does not expand the rendering library into a game framework.
