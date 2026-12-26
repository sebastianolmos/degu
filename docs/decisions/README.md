# Architecture decision records

All records below are accepted design decisions. Their status records intent. Implementation evidence belongs to the individual steps. The linked contracts own the operational details.

## ADR-001 · A reusable Rust renderer

**Context.** Educational programs and independent portfolio projects need a common implementation. **Decision.** Use Rust, wgpu and WGSL with optional host adapters. **Alternatives.** Separate JS and native renderers would duplicate semantics. A complete game engine would absorb application-specific rules. **Consequence.** Check device limits per scene. Desktop and WebGPU are the initial targets. Treat a reduced WebGL2 profile as a separate experiment. See [vision](../vision.md) and 001.

## ADR-002 · Two sources and three executions

**Context.** Running one Rust demo in JS would leave TS consumption untested. **Decision.** Share Rust scenes across desktop and Wasm, and write each TS scene against the public package. **Alternative.** Translating demonstrations only at selected milestones leaves gaps between releases. **Consequence.** Budget for two implementations, shared data and three observations. See [planning](../planning/README.md), 001 and 005.

## ADR-003 · Z-up world

**Context.** Ground-based examples benefit from a consistent XY plane. **Decision.** Use a right-handed Z-up world. **Alternative.** An earlier Y-up default would remove one conversion for glTF but change the chosen world convention. **Consequence.** Convert once at import and test skeletons and cameras. See [conventions](../conventions.md), 035 and 127.

## ADR-004 · Coordinated workspaces and separate web products

**Context.** One change often touches both consumers. **Decision.** Use Cargo and npm workspaces with a private bridge, a handwritten facade and separate gallery Wasm. **Alternatives.** Independent repositories complicate atomic updates. Direct generated exports couple public code to the generator. **Consequence.** Test packaged outputs away from workspace links. See [repository](../architecture/repository.md) and 005.

## ADR-005 · Independent GPU context

**Context.** Surface changes and device loss have different recovery costs. **Decision.** View owns independent context and presentation components. **Alternatives.** A global device obscures ownership. A device per mesh prevents ordinary sharing. **Consequence.** Borrow context temporarily and distinguish resize from device loss. See [resources](../architecture/resources.md) and 001.

## ADR-006 · Typed generational identities

**Context.** Deletion, async requests and reusable slots can leave stale references. **Decision.** Scope handles by owner, type and generation. **Alternatives.** Raw indices can silently resolve a new object. Permanent mutable references conflict with callbacks and JS lifetimes. **Consequence.** Validate before mutation and track actual resource users. See [resources](../architecture/resources.md), 016 and 042.

## ADR-007 · Retained hierarchy and explicit passes

**Context.** The first examples need little infrastructure. **Decision.** Keep local transforms authoritative and encode ordered passes directly. **Alternatives.** An upfront ECS or render graph adds scheduling and lifetime machinery before its benefit can be measured. **Consequence.** Review at 072, 117 and 123 with evidence. See [rendering](../architecture/rendering.md).

## ADR-008 · Bounded controls and independent inspection

**Context.** Lessons need in-canvas interaction while web applications may already own navigation. **Decision.** Expose a small egui control vocabulary and independent inspection operations. **Alternatives.** A full wrapper duplicates egui. DOM-only controls leave desktop examples behind. **Consequence.** Arbitrate focus and accept external DOM input. See [public behavior](../api/contract.md), 012 and 032.

## ADR-009 · Version public behavior across languages

**Context.** Updated gallery code can mask a broken consumer. **Decision.** Keep historic fixtures, coordinate public versions and version shader contracts explicitly. **Alternative.** Independent version lines save occasional releases but complicate cross-client diagnostics. **Consequence.** Validate both artifacts, handle partial publication and preserve migration instructions. See [distribution](../development/release.md) and 005.

## ADR-010 · Shared demo hosts and lesson-owned controls

**Context.** The desktop runner, gallery and standalone browser page need
stable lesson links and consistent lifecycle handling. Lesson code needs
to show the graphics operations and how controls affect them.

**Decision.** Use one catalog for lesson metadata and explicit registries
for executable mounts. Group shared Rust scenes, native entries and Wasm
bindings by lesson, with a single Rust file where the lesson fits. Keep the
TypeScript implementation independent through the public facade. Share
teaching data and browser panels across the web clients. The native window
and browser canvas hosts own platform lifecycle. Scenes and panels own
lesson state, input interpretation and frame requests.

**Consequence.** Adding a lesson updates the catalog, its applicable
registries, scene code and panel. The shared hosts dispatch through their
existing interfaces. Contract checks cover catalog keys and direct links.
See the [authoring checklist](../../demos/README.md#add-a-lesson) and
[refactor record](../planning/demo-hosts-and-gallery.md).

## ADR-011 · Host-fed input per view

**Context.** A drag can lose focus or capture before its releases reach DEGU.
Window and canvas consumers may already own event routing.

**Decision.** The consumer owns one opt-in, normalized input state per view.
The host delivers platform events and owns capture and cleanup. Core input
tracks physical keys, the primary button, position, focus and ordered
changes. Geometry changes discard positions in the old mapping and cancel
an active press. Web input maps the current CSS drawing area to the actual
drawable extent.

**Alternatives.** Implicit listeners would impose a routing policy on every
view. Delivering raw events alone would repeat recovery rules in consumers.

**Consequence.** The host must explicitly signal focus and cancellation.
Lessons own gesture interpretation and scene state. The
[input contract](../api/contract.md#9-time-and-interaction) and host regressions
cover recovery and mapping.

## ADR-012 · Host-fed simulation time

**Context.** Hosts control update and draw cadence, and applications need to
pause or replay simulation while keeping their controls live.

**Decision.** Add a manually advanced simulation stepper in Rust and the
TypeScript facade. Return elapsed step durations to the application. The
fixed mode uses a 60 Hz accumulator. Bound elapsed samples and let the host
discard a partial step when it rebaselines its timestamps.

**Alternatives.** A view-owned loop would couple simulation to drawing.
Separate platform steppers would duplicate timing and recovery rules.

**Consequence.** Consumers can advance simulation without a renderer. Hosts
keep scheduling, input and drawing, and lessons define their own metrics.
See the [time contract](../api/contract.md#9-time-and-interaction) and the
[Independent clocks checks](../../demos/README.md#independent-clocks).

## ADR-013 · Ordered sprites and linear alpha

**Context.** The main texture preset draws opaque fragments. Multiple sprites
need independent poses and sampling while sharing the same image. The color
of an overlap depends on which draw reaches the attachment last.

**Decision.** Keep the main texture path intact. Accept an ordered sprite
list per view, validate it as a unit and draw it after shared placements
and before inspection axes. Use no depth test or writes. Premultiply in
linear light before filtering. Blend with premultiplied source color, or
discard below 0.5 alpha and restore opaque color on surviving samples.

**Alternatives.** Sorting by pipeline can reverse layers. Premultiplying
after interpolation can introduce color from fully transparent texels.
Changing the existing preset would alter the output of older consumers.

**Consequences.** Applications control layering by replacing the list.
They can share one image across draws and must remove all references before
release. Check both orders, edge interpolation, the cutout boundary and
opaque main textures in the [GPU readback](../../crates/degu-gfx/src/vertex_color.rs).
See the [public contract](../api/textures.md#sprites-and-alpha--015) and
[facade tests](../../apps/gallery/test/sprites.test.mjs).
