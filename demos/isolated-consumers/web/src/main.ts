const canvas = document.querySelector("canvas")!;
const diagonal = document.querySelector<HTMLButtonElement>("#diagonal")!;
const dispose = document.querySelector<HTMLButtonElement>("#dispose")!;
const status = document.querySelector("#status")!;

async function start() {
  const rust = new URLSearchParams(location.search).get("client") === "rust";
  const client = rust ? "Rust/Wasm" : "TypeScript";
  const demo = rust ? await mountRust() : await (await import("./indexed-quad")).mount(canvas);
  let alternate = false;
  let disposed = false;

  function close() {
    if (disposed) return;
    disposed = true;
    diagonal.disabled = dispose.disabled = true;
    diagonal.onclick = dispose.onclick = null;
    window.removeEventListener("pagehide", close);
    demo.dispose();
    status.textContent = `${client} · View disposed`;
  }

  function draw() {
    try {
      demo.draw(alternate);
      status.textContent = `${client} · ${alternate ? "Bottom-left to top-right" : "Top-left to bottom-right"}`;
    } catch (error) {
      close();
      showError(error);
    }
  }

  diagonal.onclick = () => {
    alternate = !alternate;
    draw();
  };
  dispose.onclick = close;
  window.addEventListener("pagehide", close);
  diagonal.disabled = dispose.disabled = false;
  draw();
}

async function mountRust() {
  const { default: init, CanvasQuad } = await import("./rust-wasm/isolated_degu_consumer.js");
  await init();
  const view = await CanvasQuad.mount(canvas);
  return {
    draw: (alternate: boolean) => view.draw(canvas.width, canvas.height, alternate),
    dispose: () => view.free(),
  };
}

function showError(error: unknown) {
  status.textContent = error instanceof Error ? error.message : String(error);
}

void start().catch(showError);
