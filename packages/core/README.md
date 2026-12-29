# @degu-gfx/core

The TypeScript API for DEGU, a graphics library backed by Rust, wgpu, and
WebAssembly. The npm package includes the JavaScript, type declarations,
and precompiled Wasm needed by a browser application.

## Quick start

Use Node 24, a browser with WebGPU, and localhost or HTTPS.
Create an empty project with Vite:

```sh
mkdir degu-example
cd degu-example
npm init -y
npm install --save-exact @degu-gfx/core@0.1.0
npm install --save-dev --save-exact vite@7.3.8
```

Save this as `index.html`:

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <title>DEGU triangle</title>
  <canvas width="480" height="480"></canvas>
  <p id="status" role="status"></p>
  <script type="module">
    import { createView } from "@degu-gfx/core";

    const canvas = document.querySelector("canvas");
    const status = document.querySelector("#status");

    try {
      const view = await createView(canvas, [0.02, 0.02, 0.02, 1]);
      window.addEventListener("pagehide", () => view.dispose(), { once: true });
      view.resize(canvas.width, canvas.height);
      view.setTriangle({ colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] });
      view.draw();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : String(error);
    }
  </script>
</html>
```

Build and preview under a deployment subpath:

```sh
npm exec -- vite build --base=/degu/quickstart/
npm exec -- vite preview --base=/degu/quickstart/
```

Open the preview URL with the path `/degu/quickstart/`. A colored triangle
should appear on a dark canvas. Deploy the entire `dist/` directory under
the configured base path and serve the bundled `.wasm` with
`Content-Type: application/wasm`. Vite resolves the Wasm URL from the
package glue and carries the file into the build.

See the [public API contract](https://github.com/sebastianolmos/degu/blob/main/docs/api/contract.md),
[consumer examples](https://github.com/sebastianolmos/degu/blob/main/docs/api/examples.md)
and [issue tracker](https://github.com/sebastianolmos/degu/issues).

DEGU is MIT licensed. See `LICENSE` and `THIRD-PARTY-NOTICES.txt` in the
installed package.
