import { mountCanvasDemo } from "../canvas-host.mjs";
import { setupRange } from "../lesson-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    planarControls: JSON.parse(demo.controls()),
    setPlanar: (...settings) => demo.set_planar(...settings),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Planar primitives",
    label: "Planar primitive mesh",
    description: "planar-lesson",
    surfaceClass: "square-surface",
    before: `
    <p id="planar-lesson">Lower the segment count to see the disk fan or the ring's two triangles per sector. Switch to Lines and follow the closing sector back to the first vertices.</p>
    `,
    after: `
    <div id="planar-controls" class="controls">
      <label>Shape
        <select id="planar-shape" disabled>
          <option value="triangle">Triangle</option>
          <option value="rectangle">Rectangle</option>
          <option value="circle" selected>Circle</option>
          <option value="ring">Ring</option>
        </select>
      </label>
      <label for="planar-size">Size <output id="planar-size-value" for="planar-size"></output></label>
      <input id="planar-size" type="range" disabled>
      <label for="planar-segments">Segments <output id="planar-segments-value" for="planar-segments"></output></label>
      <input id="planar-segments" type="range" disabled>
      <label>Color
        <select id="planar-color" disabled>
          <option value="solid">Solid</option>
          <option value="vertex">Vertex colors</option>
        </select>
      </label>
      <label>Display
        <select id="planar-display" disabled>
          <option value="fill">Fill</option>
          <option value="lines">Lines</option>
          <option value="overlay">Overlay</option>
        </select>
      </label>
    </div>
    <output id="planar-winding" aria-live="polite"></output>
    `,
  });
  const shape = below.querySelector("#planar-shape");
  const size = below.querySelector("#planar-size");
  const sizeValue = below.querySelector("#planar-size-value");
  const segments = below.querySelector("#planar-segments");
  const segmentsValue = below.querySelector("#planar-segments-value");
  const color = below.querySelector("#planar-color");
  const display = below.querySelector("#planar-display");
  const winding = below.querySelector("#planar-winding");

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, scheduleDraw, fail }) {
      setupRange(size, demo.planarControls.size);
      setupRange(segments, demo.planarControls.segments);
      shape.value = "circle";
      color.value = "solid";
      display.value = "fill";
      sizeValue.value = `${size.value}%`;
      segmentsValue.value = segments.value;
      winding.value = "";
      let revision = 0;
      const changePlanar = async () => {
        const request = ++revision;
        const selection = shape.value;
        segments.disabled = selection !== "circle" && selection !== "ring";
        sizeValue.value = `${size.value}%`;
        segmentsValue.value = segments.value;
        try {
          const readout = await demo.setPlanar(selection, Number(segments.value), Number(size.value),
            color.value === "vertex", display.value);
          if (request !== revision || options.signal.aborted) return;
          winding.value = readout;
          scheduleDraw();
        } catch (error) {
          if (request === revision && !options.signal.aborted) fail(error);
        }
      };
      for (const input of [shape, color, display]) input.addEventListener("change", changePlanar, options);
      for (const input of [size, segments]) input.addEventListener("input", changePlanar, options);
      return { controls: [shape, size, segments, color, display] };
    },
  });
}
