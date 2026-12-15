# Current state

**Last verified** · 001 Surface lifecycle. Native Rust and Rust/Wasm share the surface clear scene. The independent TypeScript scene uses `@degu-gfx/core`. See the [001a–001e implementation and verification record at commit `349bc54`](https://github.com/sebastianolmos/degu/blob/349bc54881c52ed4ac2d92ac053fca190a7ab606/docs/status.md).

**Automated verification** · Passed on Windows. Locked native and Wasm builds, three Rust tests, formatting, Clippy on both targets, TypeScript checks, Vite production build, the simulated missing-adapter test for both web clients and the planning check passed.

**Manual verification** · All three clients exercised. The developer confirmed the color toggle, resize and recovery, including native minimize and restore and separate zero-width and zero-height checks. The native missing-adapter simulation exited with code `1` and printed recovery steps. See the [diagnostic procedure](development/testing.md#missing-adapter-diagnostic).

**Active work** · None. **Blockers** · None recorded for 001.

**Next** · 002 RGB triangle is planned and awaits authorization. See the [roadmap](planning/roadmap.md#01--foundations-and-inspection).
