import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const defaults = { image: "png", uv: "1", address: "clamp", filter: "nearest", color: "srgb" };
const imageName = (kind) => kind === "jpeg" ? "JPEG" : "PNG";

export function adaptRustDemo(demo) {
  return {
    loadImage(kind, signal) {
      signal.throwIfAborted();
      return demo.load_image(kind === "jpeg");
    },
    setUvScale: (scale) => demo.set_uv_scale(scale),
    setSampling: (address, filter) => demo.set_sampling(address === "repeat", filter === "linear"),
    setColorSpace: (color) => demo.set_color_space(color === "linear"),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Texture sampling",
    label: "An enlarged texture chart on a square",
    description: "texture-sampling-lesson",
    surfaceClass: "square-surface",
    before: `<p id="texture-sampling-lesson">Set UV scale to 2 and compare Clamp with Repeat.
      Switch the filter to inspect texel edges. Compare the gray patch in Color and Linear data.</p>`,
    after: `
    <div class="controls" id="texture-controls">
      <label>Image <select id="texture-image" disabled>
        <option value="png">PNG</option>
        <option value="jpeg">JPEG</option>
      </select></label>
      <label for="texture-uv">UV scale</label>
      <input id="texture-uv" type="range" min="0" max="2" step="0.1" value="1" disabled>
      <output id="texture-uv-value" for="texture-uv">1.0</output>
      <label>Address <select id="texture-address" disabled>
        <option value="clamp">Clamp</option>
        <option value="repeat">Repeat</option>
      </select></label>
      <label>Filter <select id="texture-filter" disabled>
        <option value="nearest">Nearest</option>
        <option value="linear">Linear</option>
      </select></label>
      <label>Interpretation <select id="texture-color" disabled>
        <option value="srgb">Color (sRGB)</option>
        <option value="linear">Linear data</option>
      </select></label>
      <button id="texture-reset" type="button" disabled>Reset</button>
    </div>
    <p id="texture-load-status" role="status"></p>`,
  });
  const image = below.querySelector("#texture-image");
  const uv = below.querySelector("#texture-uv");
  const uvValue = below.querySelector("#texture-uv-value");
  const address = below.querySelector("#texture-address");
  const filter = below.querySelector("#texture-filter");
  const color = below.querySelector("#texture-color");
  const reset = below.querySelector("#texture-reset");
  const loadStatus = below.querySelector("#texture-load-status");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw }) {
      let active;
      let displayed;
      function select(kind) {
        active?.controller.abort();
        active = { kind, controller: new AbortController(), started: false };
        loadStatus.textContent = `Loading ${imageName(kind)}…${displayed ? ` Showing ${imageName(displayed)}.` : ""}`;
      }
      async function load(request) {
        const { kind, controller: { signal } } = request;
        try {
          const committed = await demo.loadImage(kind, signal);
          if (signal.aborted || !committed) return;
          displayed = kind;
          loadStatus.textContent = `Showing ${imageName(kind)}.`;
          scheduleDraw();
        } catch {
          if (signal.aborted) return;
          if (displayed) image.value = displayed;
          loadStatus.textContent = `Could not load ${imageName(kind)}. ${displayed ? `Showing ${imageName(displayed)}.` : "Showing the placeholder."}`;
        }
      }
      function updateUv() {
        const scale = Number(uv.value);
        demo.setUvScale(scale);
        uvValue.textContent = scale.toFixed(1);
      }
      function updateSampling() {
        demo.setSampling(address.value, filter.value);
      }
      function restoreDefaults() {
        image.value = defaults.image;
        uv.value = defaults.uv;
        address.value = defaults.address;
        filter.value = defaults.filter;
        color.value = defaults.color;
        updateUv();
        updateSampling();
        demo.setColorSpace(color.value);
        select(image.value);
      }
      restoreDefaults();
      options.signal.addEventListener("abort", () => active.controller.abort(), { once: true });
      image.addEventListener("change", () => update(() => select(image.value)), options);
      uv.addEventListener("input", () => update(updateUv), options);
      for (const control of [address, filter]) {
        control.addEventListener("change", () => update(updateSampling), options);
      }
      color.addEventListener("change", () => update(() => demo.setColorSpace(color.value)), options);
      reset.addEventListener("click", () => update(restoreDefaults), options);
      return {
        controls: [image, uv, address, filter, color, reset],
        tick(width, height) {
          demo.draw(width, height);
          if (!active.started) {
            active.started = true;
            void load(active);
          }
        },
      };
    },
  });
}
