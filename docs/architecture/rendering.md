# Rendering and GPU work

Internal decisions 8–12. See [ownership](resources.md). Diagrams show data dependencies. Only enable passes required by the active example.

## 8. Pipeline selection and ordering

Use a fixed triangle pipeline in 002 and explicit edge lines in 004. When variants appear, cache by normalized structural descriptor per device.

```mermaid
flowchart TD
    Key --> Hit{Cached?}
    Hit -->|Yes| Bind
    Hit -->|No| Validate --> Store --> Bind
    Validate -->|Invalid| Diagnostic
    Bind --> Draw
```

Include shader revision, entry points, specialization constants, binding layouts, vertex formats and step modes, topology, strip state, winding, culling, output formats and masks, blend, depth, stencil, sampling and relevant multiview state. Exclude IDs, transforms, uniform values, viewport extent and labels. Texture identity can require rebinding without recompilation. Retire stale shader variants. Resizing may recreate depth attachments while preserving the pipeline.

Prepare draw records by view and pass with mesh range, material, object reference and priority. Resolve resources before entering the pass. Batch opaque draws only where safe. Preserve stable 2D layering. Conventional transparency follows opaque objects, sorted far to near with testing on and usually writes off. Intersecting planes expose limitations. Aquarium uses fixed order and writes. Follow the reference behavior for the [Journey Engine sprite queue](../planning/consumers.md#journey-engine-sprite-queue). Never sort the whole list by pipeline.

## 9. Shader contracts

Ship built-ins in the crate and share demo WGSL across all clients. Publish a minimal versioned template with 020. Describe symbols, vertex inputs, bindings, parameter formats and entry points. An ordinary 3D family may group view/time/lights at 0, material/textures/samplers at 1 and transform/normal or instance lookup at 2. Omit unused groups. Compute and screen passes can use different layouts.

Keep transfer representations separate from domain objects. Initialize padding and verify offsets, member alignment and total size against WGSL. A mat3x3 of f32 uses three columns spaced 16 bytes apart, 48 bytes total. Neither repr(C) nor Pod alone verifies the shader layout. Check effective limits before enabling variants.

## 10. Frame preparation

```mermaid
flowchart TD
    Events --> UI[Evaluate UI] --> Update --> Transforms --> Visibility --> Prepare
    Prepare --> Image{Drawable acquired?}
    Image -->|No| Retry[Keep pending work]
    Image -->|Yes| Upload --> Compute --> Passes --> Overlay --> Submit --> Present
```

Drain host events and completed requests. Route UI claims before camera input. Apply user updates and structural changes, resolve dependent cameras and bounds, order lists and allocate distinct uniform ranges. Acquire before issuing presentation-dependent work. Encode scene diagnostics with the correct depth policy. Preview images after their producers. Composite UI last. Start with one encoder and submission where practical. Confirm GPU simulation steps only after submission. Headless compute can proceed independently of presentation.

```mermaid
flowchart TD
    Shadows --> Opaque --> Transparent --> HDR
    HDR --> Bright --> Blur --> Combine
    HDR --> Combine
    Combine --> ToneMap --> UI
```

## 11. Transfer discipline

Update changed ranges, retain static geometry and upload shared data once per revision. At 042 separate generation, upload and render timing. At 088 transfer wave parameters and time while sampling hull pose locally. At 092 compare a small deterministic CPU oracle. At 095 keep output GPU-visible. Read back only for deliberate diagnostics or capture.

```mermaid
flowchart TD
    A[Read A] --> P[Write B] --> B[Read B]
    B --> Q[Write A] --> A
    A & B --> D[Draw latest confirmed state]
```

The current read buffer switches after each submitted step, including odd step counts. Check dispatch bounds for partial workgroups.

```mermaid
flowchart TD
    Current --> Integrate --> Hash --> Sort --> Ranges --> Contacts --> Next
    Next --> Instances
    Next -. next step .-> Current
```

The example supplies collision rules and sorting. Record uploaded bytes, writes, draws, live allocations, pipeline creations, CPU preparation and GPU time when supported. Separate cold compilation from steady-state runs.

## 12. Complexity thresholds

Start with a retained tree and explicit passes. Add batching when draw overhead is measured, workers when decoding or generation stalls frames and spatial acceleration when traversal dominates. Evaluate an ECS only if measured cross-cutting queries warrant it. Consider a render graph if repeated resource lifetimes, ordering bugs or dynamic pass dependencies become difficult to manage. Review at 072, 117 and 123.

**001–005 · minimal path**

```mermaid
flowchart TD
    Rust & TS --> View
    View --> Context & Presentation & Renderer
    Renderer -.-> Context
```

**006–045 · retained scene as required**

```mermaid
flowchart TD
    App --> Scene & Resources
    Scene & Resources --> Prepare --> Lists --> Renderer
    UI --> Renderer
```

**Advanced consumers · explicit passes**

```mermaid
flowchart TD
    Simulation --> Compute --> Scene
    Shadows --> Scene --> Effects --> Composite
    Inspection & UI --> Composite
```

**Possible later dependency graph**

```mermaid
flowchart TD
    Geometry --> G[G-buffer]
    G --> SSAO --> Lighting
    G & Shadows --> Lighting
    Lighting --> HDR --> Bloom --> Composite
    HDR --> Composite --> ToneMap
```
