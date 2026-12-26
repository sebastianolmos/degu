import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const defaults = { paused: false, swapped: false, flipped: false, cutout: false, nearest: false };

export function adaptRustDemo(demo) {
  return {
    configure({ paused, swapped, flipped, cutout, nearest }) {
      demo.configure(paused, swapped, flipped, cutout, nearest);
    },
    reset: () => demo.reset(),
    draw: (width, height, elapsed) => demo.draw(width, height, elapsed),
    dispose: () => demo.free(),
  };
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Sprites and alpha",
    label: "Turquoise and amber fish over pool tiles",
    description: "sprite-instructions",
    surfaceClass: "square-surface",
    keyboard: true,
    before: `<p id="sprite-instructions">Pause where the fish overlap, then swap their drawing order.
      Compare Blend and Cutout along the fins. Focus the canvas for shortcuts.</p>`,
    after: `<div class="controls">
      <button id="sprite-pause" type="button" disabled>Pause (Space)</button>
      <button id="sprite-order" type="button" disabled>Swap order (O)</button>
      <button id="sprite-flip" type="button" disabled>Flip A (F)</button>
      <label for="sprite-alpha">Alpha (M)</label>
      <select id="sprite-alpha" disabled><option value="blend">Blend</option><option value="cutout">Cutout</option></select>
      <label for="sprite-filter">Sprite filter (N)</label>
      <select id="sprite-filter" disabled><option value="linear">Linear</option><option value="nearest">Nearest</option></select>
      <button id="sprite-reset" type="button" disabled>Reset (R)</button>
    </div>
    <p id="sprite-state" role="status">Loading textures…</p>`,
  });
  const pause = below.querySelector("#sprite-pause");
  const order = below.querySelector("#sprite-order");
  const flip = below.querySelector("#sprite-flip");
  const alpha = below.querySelector("#sprite-alpha");
  const filter = below.querySelector("#sprite-filter");
  const reset = below.querySelector("#sprite-reset");
  const feedback = below.querySelector("#sprite-state");
  const controls = [pause, order, flip, alpha, filter, reset];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, resetClock, scheduleDraw, fail }) {
      let ready = !demo.load;
      let state = { ...defaults };

      function showState() {
        pause.textContent = state.paused ? "Resume (Space)" : "Pause (Space)";
        alpha.value = state.cutout ? "cutout" : "blend";
        filter.value = state.nearest ? "nearest" : "linear";
        flip.setAttribute("aria-pressed", String(state.flipped));
        feedback.textContent = `${state.swapped ? "B → A" : "A → B"} (back to front) · A faces ${state.flipped ? "left" : "right"} · ${state.cutout ? "Cutout" : "Blend"} · ${state.nearest ? "Nearest" : "Linear"} · ${state.paused ? "Paused" : "Running"}`;
      }

      function apply(action, value) {
        if (!ready) return;
        update(() => {
          if (action === "reset") {
            demo.reset();
            state = { ...defaults };
          } else {
            state = { ...state, [action]: value ?? !state[action] };
            demo.configure(state);
          }
          if (action === "paused" || action === "reset") resetClock();
          showState();
        });
      }

      pause.addEventListener("click", () => apply("paused"), options);
      order.addEventListener("click", () => apply("swapped"), options);
      flip.addEventListener("click", () => apply("flipped"), options);
      alpha.addEventListener("change", () => apply("cutout", alpha.value === "cutout"), options);
      filter.addEventListener("change", () => apply("nearest", filter.value === "nearest"), options);
      reset.addEventListener("click", () => apply("reset"), options);
      const shortcuts = new Map([[" ", "paused"], ["o", "swapped"], ["f", "flipped"],
        ["m", "cutout"], ["n", "nearest"], ["r", "reset"]]);
      canvas.addEventListener("keydown", (event) => {
        if (!ready || event.altKey || event.ctrlKey || event.metaKey) return;
        const action = shortcuts.get(event.key.toLowerCase());
        if (!action) return;
        event.preventDefault();
        if (!event.repeat) apply(action);
      }, options);

      if (ready) {
        showState();
      } else {
        // The host enables returned controls after connect. Keep this pending
        // set disabled until the fetches finish, while retaining it for cleanup.
        const enabled = [];
        options.signal.addEventListener("abort", () => {
          for (const control of controls) control.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          enabled.push(...controls);
          for (const control of enabled) control.disabled = false;
          showState();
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
          isAnimating: () => ready && !state.paused,
          tick(width, height, elapsed) { if (ready) demo.draw(width, height, elapsed); },
        };
      }
    },
  });
}
