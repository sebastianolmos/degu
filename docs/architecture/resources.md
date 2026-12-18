# Graphics ownership and scenes

Internal decisions 1–7. Continue with [rendering](rendering.md). These are responsibilities, not a mandate for separate files at 001.

## 1. Independent graphics context

View owns GpuContext, Presentation, Scene, Resources and Renderer. The context owns Device and Queue. Presentation handles surface configuration. The host maintains the window or canvas lifetime. Keep GPU and presentation separable for future offscreen work. No global device or implicit cross-view sharing.

```mermaid
flowchart TD
    V[View] --> G[GpuContext] & P[Presentation] & S[Scene] & R[Resources] & D[Renderer]
    G --> Device & Queue
    P --> Surface
    S --> Nodes
    R --> Meshes & Textures
    D --> Pipelines
    D -. borrows .-> G
    D -. resolves .-> R
```

An acquired image belongs to one frame. Release it before reconfiguration. Coalesce resize, suspend at zero size, reconfigure on a valid extent and skip transient failures without discarding pending updates. Re-evaluate outdated configuration. A lost surface may require recreation. A lost device invalidates every dependent resource. Notify the host. Reconstruction needs retained CPU data or a reproducible source.

## 2. Buffer ownership

The resource store owns persistent mesh and texture allocations. The renderer owns reusable draw uniforms, staging and temporary targets. The consumer requests explicit simulation buffers with required usages at creation. Keep encoders and passes frame-local. Pass short borrows into creation methods instead of storing references back to View.

At 007 four objects in one submission need four separate uniform regions.
Repeated queue writes to one range before submission leave draws reading the
same final data. Each placement uses a persistent 48-byte transform buffer
bound at offset zero. The renderer writes it on the first draw and when its
transform changes. Placements of the same mesh reuse its vertex, triangle index
and optional edge index buffers. All vertex-color draws in a view use the same
pipeline layout. A future frame arena can use the device's dynamic offset
alignment to give each draw a distinct range. Repeat the isolation check for
two views at 102.

## 3. Mesh representation

```mermaid
flowchart TD
    Primitive & File & Generator --> MeshData
    MeshData --> V{Valid candidate?}
    V -->|Yes| MeshRecord
    V -->|No| E[Keep prior state]
    MeshId -. resolves .-> MeshRecord
    MeshRecord --> Metadata & GpuMesh
```

MeshData is CPU input. Validate checked byte counts, finiteness, topology, attributes and indices before allocation. Different UV or normals at a corner require distinct complete vertices. MeshRecord tracks revisions, bounds, dependencies and a GpuMesh with formats, capacity, ranges and optional indices. Interleave position and color in 002. Begin with u32 indices in 003. Keep indices or edges for 004. Reassess dynamic streams at 042, CPU picking data at 045 and submeshes at 053.

Stable-layout updates preserve counts and connectivity. Validate the entire range before writing. To replace topology, prepare a candidate and check all users before swapping. Retain the logical ID on compatible replacement. A failure leaves users unchanged.

| Changed data | Revisit |
|---|---|
| Positions | Bounds and generated normals or tangents. The owner of explicit normals updates them. |
| UV | Derived tangents |
| Indices | Counts, edges, ranges, derived data and affected bounds |
| Layout | Material compatibility and pipeline choice |
| Physical buffer | Bind groups and cached references, even with the same logical ID |

## 4. Sharing

```mermaid
flowchart TD
    Earth & Mars & Jupiter --> S[Single sphere mesh]
    Earth --> A[Earth material]
    Mars --> B[Mars material]
    Jupiter --> C[Jupiter material]
```

Pose lives on the node. Material parameters are shared unless the parameter is explicitly per object. Sharing storage does not guarantee fewer draw calls. Compare hardware instancing at 072 with identical input and count.

## 5. Removal

```mermaid
flowchart TD
    Car --> Body & Front & Rear
    Front --> FL & FR
    Rear --> RL & RR
    FL & FR & RL & RR -.-> WheelMesh
```

Deleting Front removes FL and FR bottom-up. Rear still uses WheelMesh. Reject leaf deletion with children and active-camera removal without replacement or deactivation. Validate structural edits before traversal. Clearing a scene drops its links. Explicit resources remain until released or context closure. Track real dependencies including material-to-texture links. Implicit assets can retire when unused. Let wgpu retire submitted work without a global wait on every delete.

## 6. Identity and borrows

```mermaid
flowchart TD
    H[Typed handle] --> A{Owner matches?}
    A -->|No| W[Wrong owner]
    A -->|Yes| B{Occupied and generation current?}
    B -->|No| S[Stale handle]
    B -->|Yes| R[Scoped access]
```

Scope nodes to scenes and resources to contexts. Increment generation before slot reuse. Retire an exhausted slot rather than silently reviving an old handle. Copying an ID does not extend lifetime. Keep JS tokens opaque. Reject cross-instance data. Keep callbacks separate from View. Lend only the scene, input, controls and resource access needed for update. End borrows before encoding. Queue structural changes during traversal. Never hold scene borrows across await.

## 7. World transforms

```mermaid
flowchart TD
    Root --> Car & Building
    Car --> Body & Axles
    Axles --> Wheels
    Building --> Windows
    classDef changed fill:#ffdfac,color:#231500,stroke:#975000
    class Car,Body,Axles,Wheels changed
```

Local transforms are authoritative. Walk parents first, derive world and normal matrices and update bounds before visibility. Moving Car affects the highlighted subtree even when a wheel's local input is unchanged. Start with a clear traversal. Propagate dirty state or parent revisions when worthwhile. Preserve the [transform rules](../conventions.md) and test both reparent policies with singular parents.
