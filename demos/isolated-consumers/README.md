# Isolated consumers

Use the [isolated launch guide](../../docs/development/setup.md#run-isolated-consumers)
to prepare and open the packaged native Rust, Rust/Wasm, and TypeScript
clients.

1. Check the dark background and the red, green, blue, and white corners in
   counterclockwise order from the top left. Use **D** or **Switch diagonal**
   to switch the center between purple and light green with the same outline.
2. Resize the desktop window and close it. In each web client, verify that
   its Wasm request is under `/degu/test/` in the network panel. Select
   **Dispose view** and check that both buttons disable. Reload to mount again.

The preparation script runs the [production smoke tests](web/test/production.test.mjs).
From the staged `web` directory, use `npm test` to repeat them after building.
The tests cover each packaged WebAssembly entry point under the deployment
prefix, mesh uploads and draw order, disposal, and missing-WebGPU diagnostics.
With a native adapter, run the quad readback from the staging directory.

```sh
cargo test --locked --manifest-path degu-gfx-0.1.0/Cargo.toml renders_both_quad_diagonals_and_preserves_the_frame_on_invalid_input -- --ignored
```
