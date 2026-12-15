# DEGU · Drawing Engine for Geometry & UI

**A cross-platform 2D/3D rendering library built with Rust and wgpu.**

DEGU is designed for people who want to start with a triangle, inspect how an indexed mesh works, and eventually draw interactive scenes with custom shaders and GPU computation. The same Rust renderer serves desktop, Rust applications compiled to WebAssembly, and JavaScript or TypeScript applications in the browser.

**Design baseline.** This snapshot contains the approved design and planned acceptance criteria. It makes no claim of an implemented renderer, available packages or tested platform support. Code samples illustrate intended use. See [current state](docs/status.md) for the active boundary.

| I want to… | Start here |
|---|---|
| Resume work | [Agent guide](AGENTS.md), [current state](docs/status.md) and [workflow](docs/development/workflow.md) |
| Understand the purpose and limits | [Vision](docs/vision.md) and [shared vocabulary](docs/conventions.md) |
| Choose a learning exercise | [Planning guide](docs/planning/README.md) and [roadmap](docs/planning/roadmap.md) |
| Find prerequisites or affected consumers | [Capability index](docs/planning/capabilities.md) and [external contracts](docs/planning/consumers.md) |
| Sketch a consumer | [Public API](docs/api/contract.md) and [worked examples](docs/api/examples.md) |
| Locate implementation responsibilities | [Repository](docs/architecture/repository.md), [resources](docs/architecture/resources.md) and [rendering](docs/architecture/rendering.md) |
| Integrate a browser application | [Web boundary](docs/architecture/web.md) |
| Verify or distribute a change | [Testing](docs/development/testing.md), [release](docs/development/release.md) and [maintenance](docs/development/maintenance.md) |
| Understand why a choice was made | [Decision records](docs/decisions/README.md) |

Read the vision, the active step and the relevant contract first. The learning path describes future work. A later example explains why a boundary matters today without expanding today's scope.
