# Public behavior

This reference records implemented behavior and planned API direction.
Paragraphs marked **Planned** describe design intent. Current sections name
the public operations that consumers can use today. See the
[runnable examples](examples.md) and [coordinate conventions](../conventions.md).

For a focused lookup, see [initialization](#1-initialization),
[transforms](#3-nodes-and-transforms), [primitives](#4-primitives),
[vertex data](#5-vertex-data), [resource sharing](#6-resource-sharing),
[textures](textures.md), [cameras](#8-cameras), [time and input](#9-time-and-interaction),
[controls](#10-interactive-controls) or [inspection](#11-inspection).

## 1. Initialization

**Planned.** When automatic loops are available, keep them exclusive with
manual frame calls on the same clock and make start and stop repeatable.

001d exposes `degu_gfx::View::from_window` for a host-supplied window and `View::from_canvas` for a host-supplied canvas. The [native demo runner](../development/setup.md#build-and-run-natively) uses the same public view API. Set the linear RGBA clear color with `set_clear_color`, pass physical pixels to `resize` and request a frame with `draw`. The native host can notify its window immediately before presentation through the callback passed to `draw`.

In TypeScript, `createView(canvas, clearColor)` from `@degu-gfx/core` returns an empty view with `setClearColor`, `resize`, `draw` and `dispose`. Both clients suspend acquisition at zero width or height and use the last requested size on the next draw. The facade reports failures as `DeguError` with a `code` and releases the view on `dispose`. Repeated disposal is safe. Operations on a disposed view fail. Device loss reaches the host. [TypeScript entry](../../packages/core/src/index.ts)

Browser views use an sRGB render attachment for SDR presentation. Clear colors
and vertex colors enter as linear RGB. The attachment encodes RGB on write and
alpha stays linear.

An unavailable graphics adapter during mounting reports `ViewError::GpuUnavailable` in Rust and `DeguError` with code `GPU_UNAVAILABLE` in TypeScript. The diagnostic includes recovery steps for the platform. See [how to reproduce the diagnostic](../development/testing.md#missing-adapter-diagnostic).

## 2. Scenes

**Planned.** Begin with a default retained scene and implicit root. Permit direct insertion of primitive and material descriptors. A renderable node references resources held by the context. Instantiate a reusable description into distinct subtrees with independent poses. Keep camera selection per view. Avoid requiring a scene builder for a triangle.

## 3. Nodes and transforms

**Planned.** Use a tree with one parent per node. Validate owner and cycle constraints before changing links. Keep local pose by default. Explicit keep-world computes inverse(newParentWorld) · oldWorld and fails atomically if unsupported. Support affine transforms for shear. Removing a leaf rejects children. Removing a subtree invalidates all its node handles. Moving children requires explicit reparenting.

006 exposes a single affine 2D placement for the current geometry. In Rust,
use `Transform2d::from_translation`, `from_rotation` (radians) or
`from_columns`, then pass the result to `View::set_transform_2d`.
`first.then(second)` applies `first` and then `second`, so the product for
column vectors is `second * first`. Rotation around the local origin followed
by translation places that origin at the requested offset. Translation
followed by rotation rotates the offset about the center of the view.

The TypeScript view returned by `createView` adds `setTransform2d`. Pass
`[[a, b], [c, d], [tx, ty]]`, the X axis, Y axis and origin columns. This
maps `[x, y]` to `[a*x + c*y + tx, b*x + d*y + ty]` in clip space, with Y
up. Both APIs default to the identity and apply the accepted transform to
the next acquired frame. The transform persists across geometry replacement
and size changes, including a zero-size pause. Filled triangles and their
edges share the same transform. The view updates draw parameters separately
from geometry, and the host continues to own scheduling and interaction.

All six coefficients must be finite float32 values. Rust reports
`ViewError::InvalidTransform2d` for a non-finite coefficient. TypeScript
reports `INVALID_TRANSFORM_2D` for an invalid shape or a coefficient that
cannot be represented as a finite float32. A rejected update preserves the
last accepted transform.

### Scene tree · 016

Create an empty tree with `SceneTree2d::new()` in Rust or
`await createSceneTree2d()` in TypeScript. Use `add_node(local, parent)` or
`addNode(local, parent?)` to insert a node. Pass `None` or omit the parent to
attach to the implicit identity root. Each node's parent must already exist
in that tree. Links are fixed during the lifetime of the tree. Opaque
`SceneNodeId` values belong to the tree that issued them.

Use `set_local_transform` / `setLocalTransform` to edit a pose relative to
its parent. Use `world_transform` / `worldTransform` to read a snapshot in
world space. The tree composes full affine poses from the root down using
`parentWorld × local`, including shear. The third column gives the node's
world origin. Updating a parent changes the world poses of its descendants.
The CPU tree needs no canvas or GPU. The caller maps world poses into clip
space and supplies them to view placements. See the
[paired examples](examples.md#scene-tree--016).

An unknown parent or node reports `ViewError::InvalidSceneNodeId` or
`INVALID_SCENE_NODE_ID`. A non-finite local coefficient reports
`ViewError::InvalidTransform2d` or `INVALID_TRANSFORM_2D`. TypeScript also
uses this code for malformed columns and values outside the finite float32
range. Rejected insertions and local edits leave the tree intact. A
successful local edit checks the local pose. A later query reports
`ViewError::WorldTransformOverflow` or `WORLD_TRANSFORM_OVERFLOW` if
composition produces a non-finite coefficient on the path to the node.
The query leaves local poses intact so the caller can correct them.
Identifier exhaustion reports `ViewError::SceneIdExhausted` or
`SCENE_ID_EXHAUSTED`. Dropping the Rust tree or calling TypeScript
`dispose()` releases its nodes. In TypeScript, disposal is repeatable and
subsequent operations report `SCENE_TREE_DISPOSED`.

## 4. Primitives

**Planned.** Extend short constructors and adjustable descriptors to primitives
such as spheres. Support inspection or conversion to mesh data. Validate
resolution, topology, winding and seams. When a mesh omits colors, require them
for a vertex-color material or allow selection of a solid-color material.

Each view starts without geometry. In Rust, construct a triangle with
`Triangle::primitive(colors)` or `Triangle::from_vertices(vertices)`, inspect
its three vertices with `vertices()`, then call `View::set_triangle`. In
TypeScript, the view returned by `createView` adds `setTriangle({ colors })`
and `setTriangle({ vertices })`. The primitive takes colors in top,
bottom-left and bottom-right order. Explicit vertices each supply a
two-component clip-space position and a linear RGB color. The fixed shader
interpolates RGB and writes opaque fragments.

Positions must be finite float32 values and RGB components must be finite
values in [0, 1]. Rust reports the vertex index and attribute in
`ViewError::InvalidTriangleVertex`. TypeScript reports `INVALID_TRIANGLE`.
Invalid input leaves the previous triangle intact. A valid replacement is
drawn on the next acquired frame, including after a zero-size pause.

In Rust, `IndexedMesh::circle(radius, inner_radius, sides, color)` creates a
regular polygon centered at XY zero. In TypeScript,
`await createCircle({ radius, innerRadius, sides, color })` returns the
same indexed mesh data without mounting a view. An inner radius of zero
fills the polygon. A positive inner radius makes a concentric ring. The
TypeScript default for `innerRadius` is zero.

Supply at least three sides, finite radii with `0 <= innerRadius < radius`
and linear RGB in [0, 1]. Invalid descriptors report
`ViewError::InvalidCircle` or `INVALID_CIRCLE`. The usual indexed mesh size
limits also apply.

`IndexedMesh::rectangle(width, height, colors, diagonal)` in Rust and
`await createRectangle({ width, height, colors, diagonal })` in TypeScript
generate an axis-aligned rectangle centered at XY zero without mounting a view.
Width and height are full extents in XY units. Each must be finite and have a
positive half-extent in float32. The quad's color order and diagonal choices
also apply to the rectangle. Its four vertices form two counterclockwise
triangles in XY. An invalid extent reports `ViewError::InvalidRectangleSize`
in Rust. Invalid RGB values report `ViewError::InvalidMeshVertex`. TypeScript
reports `INVALID_INDEXED_MESH` for an invalid descriptor. The returned mesh
can be inspected, set as the main geometry or registered for shared use.

## 5. Vertex data

**Planned.** Extend the vertex data model to optional indices, colors, normals
and UV, and named custom attributes with declared formats. Match component
counts, finite values, vertex lengths, index range, topology and material inputs.
Report attribute, expected and received values. Reserve explicit stride,
locations, interleaving and instance layouts for advanced uses.

003 adds indexed triangle lists. In Rust, construct an `IndexedMesh` with
`from_parts(vertices, indices)` or `quad(colors, diagonal)`, inspect it with
`vertices()` and `indices()`, then call `View::set_indexed_mesh`. The view
returned by TypeScript's `createView` adds
`setIndexedMesh({ vertices, indices })` and
`setIndexedMesh({ colors, diagonal })`. Quad colors follow top-left,
bottom-left, bottom-right and top-right order. The two TypeScript diagonal
values are `"top-left-to-bottom-right"` and `"bottom-left-to-top-right"`.

Explicit meshes use the triangle's XY and linear RGB vertex format. Supply a
nonempty multiple of three zero-based u32 indices, each smaller than the
vertex count. Each buffer must fit within the default device buffer limit.
Rust reports the attribute or index location when applicable. TypeScript
validates numeric indices before converting to u32 and reports
`INVALID_INDEXED_MESH` on rejection. The view keeps one main geometry at a time.
A valid triangle or indexed mesh replaces the previous geometry on the next
acquired frame. Rejected input preserves the previous geometry.

An optional guide mesh draws in clip space after the main geometry.
It has independent vertex colors and an identity transform.
Use `View::set_guide_mesh(Some(mesh))` in Rust or
`setGuideMesh({ vertices, indices })` in TypeScript. Passing `None` or
`null` removes the guide. An invalid TypeScript mesh preserves the last guide.

## 6. Resource sharing

**Planned.** Explicit resources can outlive individual nodes within a context.
Implicit resources follow their scene users. Updating a shared mesh will
affect every placement. Create a distinct resource for independent
deformation. Expose range updates for stable topology and validated replacement
for topology changes. On failure preserve previous geometry and consumer parameters.

007 exposes flat placements of registered indexed 2D meshes. In Rust, call
`View::register_mesh(IndexedMesh)` and pass the returned `MeshId` with a
`Transform2d` to `View::add_placement`. In TypeScript, call
`registerMesh(IndexedMeshData)` and pass its result and a `Transform2d` to
`addPlacement`. Each call creates a `PlacementId`. Use
`set_placement_transform_2d` or `setPlacementTransform2d` to change that
placement's pose for the next acquired frame, including after a zero-size
pause. The first draw of a mesh uploads its geometry once. Its placements
share that geometry and use independent transforms.

Placements draw in insertion order after the main geometry and before
sprites and guides. The main geometry setters keep their existing scope.
The view owns both kinds of identifiers. Removing a placement with `remove_placement` or
`removePlacement` invalidates its identifier and keeps the mesh registered
for later use. Releasing a mesh with `release_mesh` or `releaseMesh` invalidates
its identifier after its last placement has been removed. Closing the view
releases its resources.

Foreign or expired identifiers report `ViewError::InvalidMeshId` or
`ViewError::InvalidPlacementId` in Rust and `INVALID_MESH_ID` or
`INVALID_PLACEMENT_ID` in TypeScript. Releasing a mesh that still has
placements reports `ViewError::MeshInUse` or `MESH_IN_USE`. Identifier
exhaustion reports `ViewError::SceneIdExhausted` or `SCENE_ID_EXHAUSTED`.
A rejected operation preserves the accepted geometry, placements and
transforms. See the [paired usage examples](examples.md#shared-geometry--003007).

## 7. Materials and WGSL

### Texture sampling · 014

See [texture sampling](textures.md) for XY/UV meshes, image limits, sampling,
color interpretation, asynchronous replacement, errors and paired examples.

### Texture pairs · 018

Install an opaque XY/UV mesh with two independent sRGB texture-sampler pairs
through `View::set_texture_pair_mesh` or `setTexturePairMesh`. Set each slot's
Clamp/Repeat and Nearest/Linear sampling separately, then choose typed
parameters: Split at an integer drawable X column or Blend by a finite weight
in `[0, 1]` in linear RGB. Both samples always run before selection. Pair
settings persist across geometry replacements; successful pair installation
cancels a pending 014 texture load while failure preserves the accepted
geometry, settings and pending load. Rejected parameters preserve the accepted
mode and value. Rust reports `InvalidTexturePairParameters` and TypeScript
`INVALID_TEXTURE_PAIR_PARAMETERS`; existing texture and mesh errors keep their
codes. See [texture pairs](textures.md#texture-pairs--018) for behavior, errors
and the paired Rust and TypeScript examples.

### UV distortion · 019

Install an opaque XY/UV mesh with `View::set_uv_distortion_mesh` or
`setUvDistortionMesh`. The two images are a color texture read through an sRGB
view and noise data read through a linear `Rgba8Unorm` view. Both texture-sampler
pairs use Repeat and Linear sampling. The vertex shader applies the view's main
transform and passes interpolated UVs.

Each fragment computes an X wave from V and the X phase and a Y wave from U and
the Y phase, one cycle per side. When noise is enabled, each wave is averaged
with its remapped noise channel in `[-1, 1]`: R modulates the X wave and G the Y
wave. The noise is sampled at `uv + (phase_x, 0)` for R and
`uv + (0, phase_y)` for G. Each wave scales by its strength in UV units to shift
the color lookup, and the result is opaque.

`set_uv_distortion_parameters` / `setUvDistortionParameters` take typed
parameters: `strength` in `[0, 1]` UV units for `[x, y]`, `phase` in `[0, 1)`
cycles for `[x, y]`, and the noise toggle. Strength and phase default to zero
and noise defaults to off. Validation runs on the values as float32 before
mutating state. Rejected parameters preserve the accepted values. Settings
persist across geometry replacements, while each material keeps its own
parameters. Parameter changes update only a 24-byte uniform; they do not
reupload textures or rebuild the pipeline or binding. Successful installation
cancels a pending single-texture load, while failure preserves the accepted
geometry, settings and pending load. Rust reports
`ViewError::InvalidUvDistortionParameters` and TypeScript
`INVALID_UV_DISTORTION_PARAMETERS`; existing mesh, image and load errors keep
their codes. See [UV distortion](textures.md#uv-distortion--019) for behavior,
errors and paired examples.

### Editable fragment material · 020

The **v1** template draws an opaque main `TexturedMesh` with an editable WGSL
fragment stage. The fixed vertex stage lives in
[`fragment-material-v1-vertex.wgsl`](../../crates/degu-gfx/src/shaders/fragment-material-v1-vertex.wgsl):
it reads position `vec2f` at `@location(0)`, UV `vec2f` at `@location(1)`,
applies the view's group 0 binding 0 transform and sends interpolated UV to
`@location(0)`. The editable fragment declares `fragment_main`, receives the
interpolated UV at `@location(0)` (directly or in an input struct with that
location) and returns linear `vec4f` at `@location(0)`. Presentation keeps the
sRGB target and opaque composition (no blending). The only resource binding
available to v1 fragments is a 16-byte uniform at group 1, binding 0, holding a
`vec4f`: component 0 contains `split` and components 1–3 are initialized to
zero. Other bindings or an incompatible input/vertex link reject the candidate.
Editable vertex stages, textures, binding reflection, persistence, highlighting
and compile-on-type are outside v1.

Rust separates preparation from acceptance so the async validation work owns
its device resources and does not borrow the view mutably:

```rust
let preparation = view.prepare_fragment_material(mesh, source)?;
let prepared = preparation.finish().await?;
let result = view.accept_fragment_material(prepared)?;
```

`prepare_fragment_material` captures a fresh request revision, the view
identity, the geometry epoch and the current target format. `finish` captures
WGSL module diagnostics (including one-based line and column when the backend
provides them) and validates the complete vertex/fragment pipeline, including
the link to the fixed vertex stage and the binding layout. `accept` installs
only the latest request for the same view, unchanged main geometry and matching
target format; otherwise it reports `Superseded`. A rejected result leaves the
accepted material, geometry, parameter and pending 014 texture load intact; a
successful installation cancels a pending 014 load. A newer request supersedes
older ones even when it ends in rejection, and any completed main-geometry
replacement invalidates an earlier candidate. If the target format changes, the
accepted material rebuilds only its pipeline from the last accepted compiled
shaders before the next draw; a resize with the same format keeps the pipeline.
Closing the view discards late installation.

In TypeScript, `await view.applyFragmentMaterial(mesh, source)` returns a
`Promise<FragmentMaterialResult>` whose status is `"installed"`,
`"superseded"` or `"rejected"` with a `diagnostic`. The facade checks that the
view is still mounted after the Wasm wait before accepting the candidate.
`FragmentMaterialResult::Rejected(diagnostic)` in Rust carries the same
information: a stable diagnostic code (`FRAGMENT_MATERIAL_MODULE_ERROR` or
`FRAGMENT_MATERIAL_PIPELINE_ERROR`), `phase` (`module` or `pipeline`), a
message and optional `location: { line, column }` relative to the editable
source. Pipeline compatibility failures may have no location; show the phase
and message when it is absent. Device and surface failures remain
`ViewError::DeviceLost` / `ViewError::Surface` and their existing TypeScript
codes.

`set_fragment_material_parameters` / `setFragmentMaterialParameters` change
the typed `split` parameter. It must be a finite float32 in `[0, 1]` and
defaults to `0.5`. Rejected values preserve the previous parameter and report
`ViewError::InvalidFragmentMaterialParameters` or
`INVALID_FRAGMENT_MATERIAL_PARAMETERS`. Settings persist across geometry
replacements and rejected candidates; an installed candidate takes the last
accepted split. With an active material, changing the parameter writes only the
16-byte uniform and preserves the shader modules, pipeline, mesh buffers and
binding. Existing 018/019 and basic materials still replace the fragment
material.

| Condition | Rust outcome | TypeScript outcome |
|---|---|---|
| Malformed mesh, indices or UVs | Existing textured-mesh errors | `INVALID_INDEXED_MESH` |
| Invalid split value | `InvalidFragmentMaterialParameters` | `INVALID_FRAGMENT_MATERIAL_PARAMETERS` |
| WGSL parse/validation failure | `Rejected`, module diagnostic code/phase | `{ status: "rejected", diagnostic }` |
| Invalid pipeline interface/link/binding | `Rejected`, pipeline diagnostic code/phase | `{ status: "rejected", diagnostic }` |
| Stale request, foreign view, geometry replacement or format mismatch | `Superseded` | `{ status: "superseded" }` |
| Access after view disposal | Excluded by ownership | `VIEW_DISPOSED` |

See [the paired examples](examples.md#editable-fragment-material--020) and
[the fixed vertex shader](../../crates/degu-gfx/src/shaders/fragment-material-v1-vertex.wgsl).

### Sprites and alpha · 015

Register images on a view and supply an ordered list of centered unit quads.
The view draws them after shared placements and before collider overlays and
inspection axes.
See [sprites and alpha](textures.md#sprites-and-alpha--015) for ownership,
per-draw settings, linear blending, the cutout threshold and errors.

### Sprite regions · 021

Keep the 015 full-image `Sprite2d` fields and `set_sprites` / `setSprites`.
Rust adds `SpriteDraw2d { sprite, region: Option<PixelRect> }` and
`View::set_sprite_draws` to mix full images and pixel regions in one ordered
list. TypeScript adds optional `region?: PixelRect` to `Sprite2d`. Regions use
a top-left `u32` pixel origin and positive size with exclusive right and bottom
edges. Registration retains image dimensions across upload for bounds and
overflow validation. An invalid entry reports `InvalidSpriteRegion { index }` /
`INVALID_SPRITE_REGION` and preserves the previous list and image uses.
TypeScript validates region numbers as u32 integers before serialization.

Local UV maps to region edges, `flip_x` / `flipX` reflects within the region and
sampling clamps to the centers of the first and last texel on each axis. A
one-texel region samples uniformly under both filters, and `Linear` does not
bleed from touching cells. Changing only regions updates per-draw parameters
without a new upload, sampler, quad or pipeline. See the
[textures contract](textures.md#sprite-regions--021) and
[paired examples](examples.md#sprite-regions--021).

### Sprite groups · 024

Keep the 015/021 sprite path and add `SpriteGroup2d<'a> { draws: &'a
[SpriteDraw2d], grayscale: f32 }` with `View::set_sprite_groups` in Rust, and
`SpriteGroup2d { draws: readonly Sprite2d[]; grayscale: number }` with
`setSpriteGroups(groups)` on the TypeScript `SpriteCanvasView`. The parameter is
finite float32 in `[0, 1]`; TypeScript converts with `Math.fround` before
checking. Groups and draws keep input order, empty groups draw nothing and an
empty array clears only sprites. `set_sprites` / `setSprites` keep replacing all
sprites with grayscale `0`, preserving clip, image uses, regions, filters,
ordering and existing errors with the flattened draw index. Invalid groups
report `InvalidSpriteGroup { index }` / `INVALID_SPRITE_GROUP`, and any
rejection preserves the accepted groups, draws, image uses and parameters.

The shader averages linear tinted RGB with `(r + g + b) / 3` and mixes from the
tinted color at `0` to that average at `1`. Blend averages premultiplied color
without changing alpha; Cutout keeps its 0.5 discard and opaque output after
tint. Each active group uses its own aligned uniform range, so changing only
grayscale updates that uniform without recompiling, capturing the scene or
rebuilding resources. See [textures and sprites](textures.md#sprite-groups--024)
and [paired examples](examples.md#sprite-groups--024).

### Planned material capabilities

**Planned.** Separate per-view camera and time, shared material values and per-object tint. Add lit presets, a custom vertex/fragment pair and specialized passes. Declare required attributes, resources and parameter types. Parameter changes update data. Source changes stage a new candidate. Keep the previous working material on failure. The 020 template v1 above is the first version of the editable fragment path.

## 8. Cameras

**Available.** An orthographic `Camera2d` fits a positive logical width and
height into the effective drawable extent with a uniform scale. At zoom 1,
the logical rectangle is fully visible. The frame stays centered and keeps
the same bounds when the camera center or zoom changes. Pass the actual
`View::drawable_size()` or `drawableSize()` after each resize. A zero extent
or a valid fit that covers no pixel centers yields no frame. Recompute the
frame with the same pose to preserve the center and zoom across resizes.

In Rust, construct `Camera2d` from the logical size, world center and zoom,
then resolve it with `frame`. In TypeScript, await
`createCamera2d(logicalSize)` once and call `camera.frame(drawableSize, pose)`.
The frame returns a world-to-clip transform for the whole drawable. Compose
a local placement before it. It also returns the fitted pixel rectangle.
The continuous projection preserves the aspect ratio. The pixel rectangle
includes pixel centers on the left and top edges and excludes those on the
right and bottom. Use that half-open pixel rectangle to gate pointer actions.

World XY increases right and up. Drawable pixel XY increases right and down
from the top left of the full drawable. `world_to_pixel` / `worldToPixel`
and `pixel_to_world` / `pixelToWorld` accept finite positions on either side
of the clip edges. They use double precision, while draw transforms use
float32. `zoom_at` / `zoomAt` returns an updated camera or pose for an
absolute zoom with the supplied drawable point anchored. To pan, change the
center in world units. Gesture ownership, limits, reset pose and host events
belong to the consumer. Dispose TypeScript frames after use. Their copied
transform and rectangle remain readable, while further conversions report
`CAMERA_FRAME_DISPOSED`.

Apply the rectangle with `View::set_scene_clip(Some(rect))` or
`setSceneClip(rect)`. It applies to world draws (main geometry, placements,
sprites, collider overlays, grid and axes) and leaves the full drawable available to the clear and
clip-space guides. The rectangle persists across resizes and is intersected
with the current drawable on each draw. When the intersection is empty,
world draws are skipped. `None` or `null` restores full drawable drawing,
the default. This operation leaves all transforms as supplied by the
consumer.

Invalid camera values, non-finite conversion results and non-finite or
degenerate float32 projections report `ViewError::InvalidCamera2d` or
`INVALID_CAMERA_2D`. Rectangles require positive integer pixel dimensions
and edges representable as u32. An invalid rectangle reports
`ViewError::InvalidSceneClip` or `INVALID_SCENE_CLIP` and preserves the
previous rectangle. See [orthographic camera usage](examples.md#orthographic-camera).

**Planned.** Offer 3D perspective and orthographic cameras, orbit and
first-person adapters. The application owns tracking. Allow switching active
camera and inspecting another frustum without changing the saved pose.
Validate clipping planes and viewport aspect.

## 9. Time and interaction

**Available.** Create one `InputState` in Rust or one `createInput()` in
TypeScript per input-enabled view. It starts unfocused and works without a GPU.
The host supplies events and owns listeners, focus and pointer capture. A
physical key code identifies each side of a modifier independently. The
host supplies real key transitions, and repeated presses and unmatched
releases are ignored. Accepted changes are ordered and drain on update.
Held keys, button and position are independent of that drain.

Focus loss clears held keys, button and pointer position, and emits a focus
change. Focus gain starts empty. A host reports an outside release or lost
capture as cancellation. Cancellation clears held input and preserves focus.
Leaving the pointer region clears its position, and cancels if the primary
button is down. The application uses a new press to start another gesture.
An application treats `Focus(false)` or `Cancel` as the end of any active
gesture and chooses what to retain in the scene.

Pointer positions use drawable pixels with origin at the top left, X right
and Y down. Convert web client coordinates with the current drawing area's
viewport-relative CSS rectangle and the actual next drawable extent. Use
`drawable_size()` in Rust or `drawableSize()` in TypeScript after resize to
account for device limits. `CanvasMetrics::position` and
`Input.canvasPosition` handle each axis separately and return no position for
empty or invalid metrics. Outside coordinates are retained for bounds
checks. If a mapping changes, use `reset_pointer()` or `resetPointer()` to
discard queued positions from the old mapping and cancel an active press.

**Available.** `InputState` also carries independent multi-contact touch state,
and `createInput()` returns a `TouchInput`, which extends `Input`. Apply
`TouchInputEvent::Start` and `Move` with a signed 32-bit integer `id` and a
drawable-pixel position, or `End` and `Cancel` with only the `id`, through
`push_touch` in Rust or `pushTouch` in TypeScript. Identifiers are opaque. Local
`End` and `Cancel` transitions affect only that contact, leaving other contacts,
held keys and the primary pointer untouched. A `Move` to the current position,
a duplicate `Start`, a transition for an inactive contact, a nonfinite position
and any touch event while unfocused are ignored without changing state or
queueing a change. TypeScript rejects nonfinite positions, malformed events and
non-integer or out-of-range signed 32-bit identifiers with `false` before
calling the bridge.

Touch state and its ordered changes are separate from keyboard and mouse state
and changes. Snapshot active contacts with `touches` / `touch_position` and
drain `take_touch_changes` in Rust, or call `readTouches` in TypeScript to
receive ascending-ID `contacts` and drained `changes`. Draining preserves active
contacts and delivers a complete contact sequence between reads in platform
order. Focus loss and global `Cancel` clear all contacts, append a local
`Cancel` for each active identifier and leave the keyboard channel's existing
`Focus(false)` or `Cancel` change intact. A geometry change through
`reset_pointer` / `resetPointer` also invalidates contacts, dropping queued
starts and moves from the old mapping while retaining queued terminals and
appending local cancellations for active contacts. `reset_touches` /
`resetTouches` performs the same touch cleanup without affecting keys or the
primary pointer. See [concurrent touches](examples.md#concurrent-touches) for a
paired example.

Route captured UI input before camera actions through the [controls panel](#10-interactive-controls).

**Available.** Create a `TimeStepper` with `TimeStepper::default()` in Rust
or `await createTimeStepper()` in TypeScript. It starts unpaused in delta
mode. Pass monotonic elapsed seconds to `advance` and run the returned
`count` updates of `seconds` each. Delta mode returns one update for each
positive finite sample. Fixed mode emits whole 1/60-second steps and keeps
the fraction for the next call. Each call accepts up to 100 ms of elapsed
time, so fixed mode returns at most six steps. Paused, nonpositive and
nonfinite samples yield zero steps. The caller chooses when to update UI,
apply its simulation steps and draw.

Use `set_mode(StepMode::Fixed)` or `setMode("fixed")` to select fixed mode
and `set_paused` or `setPaused` to change pause state. Mode and pause
transitions discard partial steps. Repeating the same setting preserves
them. On interruption, use `reset` to discard the fraction and rebaseline
the host timestamp before feeding elapsed time again. The caller owns
simulation state and the host clock. TypeScript has no canvas or GPU
requirement, and repeated `dispose` calls are safe. A valid operation after
disposal reports `TIME_STEPPER_DISPOSED`. See
[manual time stepping](examples.md#manual-time-stepping).

### Virtual gamepad · 025

**Available.** A view can own one optional configurable virtual gamepad with a
radial joystick and a circular action button. In Rust construct a
`VirtualGamepadConfig` with `board_size`, `joystick_center`, `joystick_radius`,
`knob_radius`, `dead_zone`, `button_center`, `button_radius` and a
`VirtualGamepadPalette` containing `base`, `knob`, `knob_active`, `button` and
`button_active`. TypeScript uses `boardSize`, `joystickCenter`,
`joystickRadius`, `knobRadius`, `deadZone`, `buttonCenter`, `buttonRadius` and
`palette` with `base`, `knob`, `knobActive`, `button` and `buttonActive`. Board
and control coordinates are logical units from the top left with X right and Y
down. Palette entries are linear RGBA components in `[0, 1]` with straight
alpha.

Attach or replace the gamepad with `View::set_virtual_gamepad(Some(config))` or
`setVirtualGamepad(config)`; pass `None` or `null` to remove it. A valid first
configuration starts visible and any accepted configuration or removal
neutralizes contacts and values, requiring a fresh start to acquire a control.
`View::set_virtual_gamepad_visible` / `setVirtualGamepadVisible` hide or show it.
Hiding removes its drawing and neutralizes contacts; showing again leaves it at
rest until a fresh start. Tokens for hidden or removed gamepads are ignored.

Validation requires finite float32 values, a positive board size, positive radii
with `knob_radius < joystick_radius`, a finite dead zone in
`[0, joystick_radius)`, colors in `[0, 1]`, both initial touch zones fully inside
the board and disjoint initial zones. Invalid updates report
`ViewError::InvalidVirtualGamepadConfig` or `INVALID_VIRTUAL_GAMEPAD_CONFIG`,
preserve the accepted configuration, visibility, drawing and values, and are
rejected before changing state. TypeScript also rejects malformed descriptors
before calling Wasm.

The view fits the logical board into the current drawable with one uniform scale
through `Camera2d`, independently of the game camera. Drawing and contact
mapping use that same fixed framing and its board clip. The base, knob and
button are procedural 64-sided disks drawn by a separate channel that reuses
the collider overlay renderer and WGSL. The gamepad draws after the scene,
placements, sprites, collider overlays and clip-space guides and before the
controls panel, can coexist with application colliders and draws even when the
application has no geometry. Its own board clip is independent of the scene
clip. Moving, pressing or hiding reuses the prepared pipeline and buffers.

Forward normalized touch changes with `View::update_virtual_gamepad(changes)` or
`updateVirtualGamepad(changes)` in TypeScript and read the returned
`VirtualGamepadState` (Rust) or `{ direction, buttonDown }` (TypeScript). A touch
start acquires a free control only when it falls inside that control's initial
zone. A contact keeps its control until that identifier ends or is cancelled;
moves update the joystick even across zones or beyond the board edge, while the
button stays held until its owner ends. Additional contacts, starts outside the
zones that later cross them, duplicate starts, invalid positions, moves of
inactive identifiers and unknown terminals are ignored. Local ends and
cancellations affect only their own control. `direction` has X right and Y up,
with length at most 1: it is zero inside the dead zone, linearly remaps the rest
of the radius and saturates at the edge. The knob shows the effective vector and
active palette while owned; the button shows its active palette while held. A
hidden or removed gamepad, or an empty drawable, suspends drawing, neutralizes
active contacts and returns a neutral state requiring a fresh start. See
[virtual gamepad](examples.md#virtual-gamepad--025) for a paired integration.

**Planned.** Extend normalized input to cover wheel and non-touch secondary
pointer devices.

## 10. Interactive controls

012 adds an optional egui panel. Enable the Rust crate feature `controls`,
construct a `ControlPanel` and attach it with `View::set_control_panel`.
In TypeScript, call `setControlPanel` on a view created by `createView`.
An attached panel draws over the scene in the same window or canvas.
Replacing or removing the panel releases its resources and pending changes.
In Rust, `ControlPanel::set_status_text` supplies read-only text below the
heading on the next update. An empty string hides it. Status text emits
no widget changes and can be used with an empty widget list.

The supported widgets are a numeric slider, an opaque sRGB color picker,
a checkbox and a button. Keys must be nonempty and unique within a panel.
A slider requires finite increasing float32 bounds and an initial value
inside those bounds. The picker uses RGB bytes. Convert them to linear RGB
before using them as vertex colors. Validate application values independently
of widget bounds.

After resize, pass the drawable extent, pixels per point and ordered
normalized input to `ControlPanel::update`, or call `updateControls` on the
TypeScript view with input and pixels per point. Give only the returned
scene events to the camera. The primary press chooses the destination for
the full gesture. Focus loss, cancellation and mapping changes end that
gesture. The host owns listeners, pointer capture and redraw scheduling.
Pass events from the normalized input state and use its pointer reset when
the coordinate mapping changes.

Drain control changes during update with `take_changes` in Rust. TypeScript
returns and drains them from `updateControls`. Edits and button presses
are ordered and consumed once. Use `ControlPanel::set` or `setControlValue`
to synchronize external DOM input or a preset with the same application
state. A programmatic set emits no change. An invalid key, type or value
leaves the current widget state intact. TypeScript reports
`INVALID_CONTROLS` for invalid panel descriptors or value updates.
See [interactive controls usage](examples.md#interactive-controls).

**Planned.** Add choice widgets when a lesson needs them.

## 11. Inspection

**Planned.** Extend inspection with selectable planes, 3D collision volumes,
frusta and intermediate image previews. Expose raw and linearized depth and
support depth-tested diagnostics.

004 exposes `View::set_triangle_display(TriangleDisplay)` in Rust and
`setTriangleDisplay("fill" | "lines" | "overlay")` on the TypeScript view.
Fill is the default. Lines draws opaque white segments against the clear color.
Overlay draws the same segments after the filled triangles. The selection takes
effect on the next acquired frame and persists when geometry changes or drawing
is suspended. An empty view still clears normally. TypeScript reports
`INVALID_TRIANGLE_DISPLAY` for unknown modes and preserves the previous selection.

Use `View::set_guide_display` or `setGuideDisplay` to set the guide mesh's
individual mode. To apply a mode to all vertex-color triangle draws, use
`View::set_triangle_display_override(Some(mode))` or
`setTriangleDisplayOverride(mode)`. The override takes priority over both
individual settings, including when either mesh is replaced. Passing `None`
or `null` restores the latest individual settings. Both individual modes
default to Fill, and the override starts disabled. The override also applies
to all shared mesh placements. Clearing it restores those placements to Fill.

For a triangle with indices `a, b, c`, the renderer issues line-list pairs
`a, b, b, c, c, a` using the same vertices. A standalone triangle uses implicit
indices `0, 1, 2`. Each triangle contributes its own edges, including shared
edges, so the quad's diagonal follows its current triangle indices. The renderer
builds edge buffers only when needed and uses WebGPU line-list primitives.

009 adds `View::set_inspection_2d(Some(Inspection2d))` in Rust and
`setInspection2d(options)` on the TypeScript view. Each call replaces the
configuration for the next acquired frame. The default hides both pairs of
axes and the grid, sets the axis length to one and uses the identity
world-to-clip transform. Pass `None` or `null` to restore these defaults. The
configuration persists across geometry replacement and resize, including a
zero-size pause.

Local and world axes have independent visibility and share a length in their
respective coordinate systems. Each pair shows positive X in red and positive
Y in green. Local axes use the main geometry's existing transform, including
scale and shear, and draw when that geometry exists. World axes and the grid
use the supplied world-to-clip transform, independent of the main geometry
and shared mesh placements. For aspect correction, compose the world-to-clip
transform into the main geometry's transform once, and also supply it
separately for world inspection.

The optional white grid is centered on the world origin. The half extent
defines the square's bounds and the spacing defines the integer offsets from
zero in both directions. Both use world units. The view draws the grid before
geometry, then the world and local axes after the main geometry, shared
placements, sprites and collider overlays. Existing guide meshes draw last.
Triangle display and its override apply to vertex-color geometry and guide
meshes. Inspection lines use their own display settings.

Axis length, grid half extent and spacing must be positive and finite in
float32. Each grid direction allows up to 256 offsets on each side of zero
plus the center line. All world-to-clip coefficients must be finite in float32.
Invalid settings report `ViewError::InvalidInspection2d` or
`INVALID_INSPECTION_2D` and preserve the previous configuration. See
[2D inspection usage](examples.md#2d-inspection).

### Collider overlays · 023

**Available.** A view can draw an ordered list of application-supplied 2D
collider aids with `View::set_collider_overlays_2d(world_to_clip, overlays)` in
Rust or `setColliderOverlays2d(worldToClip, overlays)` on the view returned by
`createView` in TypeScript. Rust describes each entry with
`ColliderOverlay2d::Bounds { center, size, color }` or
`ColliderOverlay2d::Circle { center, radius, color }`. TypeScript uses the
corresponding `{ shape: "bounds", center, size, color }` and
`{ shape: "circle", center, radius, color }` objects. Colors are linear RGBA
components in `[0, 1]` with straight alpha. Bounds use a center and full width
and height; circles use a center and radius, all in world units. The library
receives geometry, color and projection; the application chooses positions,
radii, visibility and the meaning of contact.

Bounds draw four axis-aligned rectangle edges without a fill or diagonal.
Circles draw a filled 64-sided disk whose vertices include the four cardinal
points. Each shape uses the supplied world-to-clip transform and the scene
clip, independently of the main geometry transform, placements and sprites.
The view copies and atomically replaces the whole list, accepts at most 256
entries and starts empty. A valid empty list clears the overlays. The state is
local to the view and persists across geometry changes, resizes and zero-size
suspension.

The overlays draw after shared placements and sprites, and before inspection
axes, guide meshes and the controls panel. Composition follows list order with
premultiplied linear color in the shader output, standard premultiplied alpha
blending and no depth test or writes. The clear color and clip-space guides keep
their existing scope. Pipelines and buffers are prepared lazily, retained for
later updates, and reused unchanged when only the camera transform changes.

Validation rejects a nonfinite transform, more than 256 entries, a nonfinite
center, a nonpositive or nonfinite size or radius, RGBA outside `[0, 1]`, or a
world or projected extreme that cannot be represented in `f32`. All errors use
`ViewError::InvalidColliderOverlay2d` / `INVALID_COLLIDER_OVERLAY_2D`; a
rejected update preserves the previous transform and list. TypeScript also
rejects malformed JS descriptors and values that become invalid when rounded to
`f32`. See [collider overlay usage](examples.md#collider-overlays--023).

## 12. Evolution

Keep the short path working as options arrive. Prefer defaults and builders over public exhaustive configuration literals. Keep wgpu, generated bindings and GUI internals private. Use array conversions and minimal public types before taking on a public math dependency. Preserve previous consumers, shader contracts and typed error codes under the [compatibility policy](../development/release.md).
