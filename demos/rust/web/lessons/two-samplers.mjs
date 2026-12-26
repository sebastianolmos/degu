import { mountCanvasDemo } from "../canvas-host.mjs";
import { adaptRustInput } from "../canvas-input.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

export function adaptRustDemo(demo) {
  return {
    input: adaptRustInput(demo),
    setMode: (mode) => demo.set_mode(mode === "split"),
    setSplitColumn: (column) => demo.set_split_column(column),
    setBlendWeight: (weight) => demo.set_blend_weight(weight),
    setFilterA: (linear) => demo.set_filter_a(linear),
    setFilterB: (linear) => demo.set_filter_b(linear),
    reset: () => demo.reset(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

const filterLabel = (filter) => filter === "linear" ? "Linear" : "Nearest";

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Two samplers",
    label: "Warm checker and cold stripe patterns combined in one centered square",
    description: "two-samplers-instructions",
    surfaceClass: "two-samplers-surface",
    keyboard: true,
    before: `<p id="two-samplers-instructions">Drag inside the square in Split to move the
      pixel-aligned cut. Switch to Blend to combine both samples in linear light, and compare
      each slot's filter independently. Filter A and Filter B also change their own pattern in Split.</p>`,
    after: `<div class="controls" id="two-samplers-controls">
      <label for="two-samplers-mode">Mode</label>
      <select id="two-samplers-mode" disabled>
        <option value="split">Split</option>
        <option value="blend">Blend</option>
      </select>
      <div id="two-samplers-split-controls">
        <label for="two-samplers-split">Split position</label>
        <input id="two-samplers-split" type="range" min="0" max="100" step="1" value="50" disabled>
        <output id="two-samplers-split-value" for="two-samplers-split">0 / 0</output>
      </div>
      <div id="two-samplers-blend-controls" hidden>
        <label for="two-samplers-blend">Blend weight</label>
        <input id="two-samplers-blend" type="range" min="0" max="100" step="0.1" value="50" disabled>
        <output id="two-samplers-blend-value" for="two-samplers-blend">50.0%</output>
      </div>
      <label for="two-samplers-filter-a">Filter A</label>
      <select id="two-samplers-filter-a" disabled>
        <option value="nearest">Nearest</option>
        <option value="linear">Linear</option>
      </select>
      <label for="two-samplers-filter-b">Filter B</label>
      <select id="two-samplers-filter-b" disabled>
        <option value="nearest">Nearest</option>
        <option value="linear">Linear</option>
      </select>
      <button id="two-samplers-reset" type="button" disabled>Reset</button>
    </div>
    <p id="two-samplers-state" role="status">Loading textures…</p>`,
  });
  const mode = below.querySelector("#two-samplers-mode");
  const splitControls = below.querySelector("#two-samplers-split-controls");
  const split = below.querySelector("#two-samplers-split");
  const splitValue = below.querySelector("#two-samplers-split-value");
  const blendControls = below.querySelector("#two-samplers-blend-controls");
  const blend = below.querySelector("#two-samplers-blend");
  const blendValue = below.querySelector("#two-samplers-blend-value");
  const filterA = below.querySelector("#two-samplers-filter-a");
  const filterB = below.querySelector("#two-samplers-filter-b");
  const reset = below.querySelector("#two-samplers-reset");
  const feedback = below.querySelector("#two-samplers-state");
  const controls = [mode, split, blend, filterA, filterB, reset];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      blendControls.hidden = true;

      function showControls() {
        const splitMode = readout.mode === "split";
        mode.value = readout.mode;
        splitControls.hidden = !splitMode;
        blendControls.hidden = splitMode;
        split.max = String(readout.quadWidth);
        split.value = String(readout.splitColumn);
        splitValue.textContent = `${readout.splitColumn} / ${readout.quadWidth}`;
        const percent = (readout.blendWeight * 100).toFixed(1);
        blend.value = percent;
        blendValue.textContent = `${percent}%`;
        filterA.value = readout.filterA;
        filterB.value = readout.filterB;
        const filters = `Filter A ${filterLabel(readout.filterA)} · Filter B ${filterLabel(readout.filterB)}`;
        feedback.textContent = splitMode
          ? `Split · Column ${readout.splitColumn} / ${readout.quadWidth} · ${filters}`
          : `Blend · ${percent}% · ${filters}`;
      }

      function apply(action) {
        if (!ready) return;
        update(() => {
          action();
          readout = demo.readout();
          showControls();
        });
      }

      mode.addEventListener("change", () => apply(() => demo.setMode(mode.value)), options);
      split.addEventListener("input", () => apply(() => demo.setSplitColumn(Number(split.value))), options);
      blend.addEventListener("input", () => apply(() => demo.setBlendWeight(Number(blend.value) / 100)), options);
      filterA.addEventListener("change", () => apply(() => demo.setFilterA(filterA.value === "linear")), options);
      filterB.addEventListener("change", () => apply(() => demo.setFilterB(filterB.value === "linear")), options);
      reset.addEventListener("click", () => apply(() => demo.reset()), options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading textures…";
        options.signal.addEventListener("abort", () => {
          for (const control of controls) control.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          enabled.push(...controls);
          for (const control of enabled) control.disabled = false;
          showControls();
          scheduleDraw();
        }).catch((error) => {
          if (options.signal.aborted) return;
          feedback.textContent = "Reopen this lesson to retry.";
          fail(error);
        });
        return panel(enabled);
      }
      return panel(controls);

      function panel(activeControls) {
        return {
          controls: activeControls,
          input: demo.input,
          tick(width, height) {
            if (!ready) return;
            demo.draw(width, height);
            const next = demo.readout();
            if (JSON.stringify(next) !== JSON.stringify(readout)) {
              readout = next;
              showControls();
            }
          },
        };
      }
    },
  });
}
