# Conventions and vocabulary

| Term | Meaning |
|---|---|
| Client | Rust native, Rust/Wasm, or JS/TS calling the npm package. Two hosts, desktop and browser, support three executions. |
| View | Root for one presentation lifecycle and its graphics context. A viewport is a pixel region. |
| Scene / node | Retained hierarchy and one placed element. A node describes pose and usage. |
| Mesh / primitive | Validated geometry resource / convenient description that produces geometry. |
| Material / pipeline | Appearance and drawing policy / compiled structural GPU configuration. |
| Handle | Opaque typed identity scoped to its owner and generation. |
| Instance | An independent placement of shared data. Hardware instancing is a later batching technique. |
| Frame / simulation step / pass | Presentation attempt / one state transition / one stage of GPU work. Each can occur at a different rate. |
| Inspection / capture | On-GPU visualization of intermediate results / explicit export for examination. |
| Step / key | Three-digit learning position / stable semantic demo identity such as indexed-quad. Planning stages such as 7B are separate. |

## Coordinates

Use a right-handed 3D world. Positive Z is up, XY is ground. Draw X red, Y green, Z blue. A useful initial eye is [0, −5, 2] looking toward the origin. Local camera forward is −Z and local up is +Y. World up guides orientation. Depth is normalized to [0, 1]. Use the matching projection. Test near and far explicitly.

World 2D uses X right and Y up. HUD coordinates start at the upper left with Y down. Declare logical units. Convert pointer positions via the canvas rectangle and actual drawable scale, then undo viewport offsets and camera projection. Recompute after scrolling, resize or density changes. Letterbox a 600×900 design without stretching circles.

Use seconds, radians and column vectors. Apply clip = P · V · M · p, local = T · R · S and world = parentWorld · local. Offer degree helpers. Use quaternions in 3D and rotation around Z in 2D. Preserve affine shear explicitly. Rotate around a pivot through a parent. Transform normals by the inverse transpose of the linear transform and reject singular transforms when normals are required.

For Y-up glTF, apply +90° around X once at a common conversion root, mapping (x,y,z) to (x,−z,y). Verify mesh and skeleton together. Preserve the original file and record tool settings for offline conversion. Check orientation, scale, materials, clip durations, root motion and sampled poses.

## Color and timing

Classify color images and linear data at first upload. Normal maps and scalar fields are data. Decode and encode color exactly once at the intended boundaries. Separate alpha clipping, blending, depth comparison and depth writes. Declare the alpha convention for each material family.

A host chooses an automatic clock or manual frame submission for a view. Simulation pause may leave UI and inspection live. Compare results at fixed simulation times, with a known seed and physical resolution.

## Example controls

Surface clear (001) is the lesson for manually forcing a zero-sized surface.
Keep **Render size**, **Zero width**, **Zero height**, and equivalent keyboard
shortcuts out of new examples in native Rust, Rust/Wasm, and TypeScript.
Exercise zero-size recovery with automated tests and use normal resizing or
minimize and restore for manual checks.
