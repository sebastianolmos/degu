# External consumer contracts

Use the exact observations in [the roadmap](roadmap.md) and check the prerequisite column of [the index](capabilities.md) before opening a separate project. Capture reference evidence and label original behavior, intentional corrections and optional enhancements separately. Commit identifiers record the audited source.

| Step | Reference | Boundary and risk |
|---|---|---|
| 026 | P1 Space War · d33210c | Preserve layer order and rates. World and HUD desaturate together before the color banner. Touch and restart are enhancements. |
| 033 | P4 Final Reality · 1c6d260 | Compare at 1000×740. The application may use DOM for forms, cards and navigation. Turns, audio and creator workflow stay external. |
| 044 | N2 Raup shells | Independent TS consumer. Measure generation, GPU upload and drawing separately before optimizing. |
| 056 | P2 Crazy Racer · 2de75ca | Use grouped geometry, banked frames and a path-derived minimap. Record sky centering and seam corrections. Do not block on OBJ. |
| 071 | P3 EDP Aquarium · 3fc1201 | Exposed cell faces and an exterior mask visible through walls. Adjustable width and opacity. Verify original Q behavior and opacity before claiming fidelity. Instancing and marching cubes are independent. |
| 075 | N3 Romanesco | Treat this as exploratory geometry. Show counts and limits before generating high growth levels. |
| 090 | P6 Sea Animation · 11396dd | Share three waves and one clock. Compare multipoint hull sampling as a separate improvement. Shore foam and ripples are independent. |
| 094 | P5 Conway GPU · 609dccc | Include history immediately. Keep world size independent from viewport and windowless benchmark external. |
| 100 | P7 Particle System · 34ab63c | Validate synthetic core after 098 as 100a, then use 099 to reach full 100b configurations. Precomputed XYZ does not require runtime voxelization. Preserve all additional scenes. |
| 120 | P8 Journey Engine · 8ca0bfd | Limit scope to inspection and the [sprite queue](#journey-engine-sprite-queue). Compare in HDR after isolated 063 and 064. Exclude CatchGame. |

## Journey Engine sprite queue

Draw the reference transparent sprites from farthest to nearest using squared Euclidean distance from the active camera. Break distance ties using `ks.x`. The direction of the secondary sort is pending verification. Keep depth writes enabled and draw these sprites last in the HDR pass, after opaque objects and before bloom.

## Integration checks beyond the teaching scenes

- P1 owns waves, cooldowns, lives, collisions and a pausable clock. Use a 600×900 logical reference and avoid shader recompilation per frame.
- P4 owns validation and turn scheduling. Keep the browser thread responsive, start audio by gesture and adapt exit to page lifecycle.
- N2 owns the equation and resolution. Picking follows the milestone. Basic lighting suffices.
- P2 owns the spline, corrected binormals, (t,s) placement, bot and lap logic. Capture the reference route and camera cuts. Stencil, texture minimaps and a cubemap are unnecessary.
- P3 preserves NPY axis order during offline conversion. Thresholds, fish movement and fin animation belong to the application. Shadows and refraction are optional.
- N3 uses finite iteration and a visible budget. Add culling only after measuring benefit. The model makes no biological validation claim.
- P6 verifies a positive timestep and the summed derivatives. One panel is acceptable if it retains all controls and the view.
- P5 configures a fixed world before launch. Report unavailable compute explicitly or identify a CPU fallback. Measure simulation and presentation separately.
- P7 supplies WGSL kernels, spatial grid, sort and physics. Require 099 for the extended configurations. Avoid a CUDA dependency.
- P8 saves the prior camera, preserves freeze and checks 41 XY lines per direction. Extra thickness and the browser shortcut may vary.
