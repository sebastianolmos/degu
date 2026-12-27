import { mountCanvasDemo } from "../canvas-host.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";

const prefix = "collision-circles";
const contactLabels = { separated: "Separated", tangent: "Tangent", overlapping: "Overlapping" };

export function adaptRustDemo(demo) {
  return {
    setDistance: (distance) => demo.set_distance(distance),
    setSpriteBounds: (visible) => demo.set_sprite_bounds(visible),
    setCollisionCircles: (visible) => demo.set_collision_circles(visible),
    reset: () => demo.reset(),
    readout: () => JSON.parse(demo.readout()),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

function formatState(readout) {
  const contact = contactLabels[readout.contact] ?? readout.contact;
  return `Distance ${readout.distance} \u00b7 Sum of radii ${readout.radiusSum} \u00b7 ${contact}`;
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Collision circles",
    label: "Two tinted fish on a 480 by 270 board with sprite bounds and translucent collision circles",
    description: `${prefix}-instructions`,
    keyboard: true,
    before: `<p id="${prefix}-instructions">Move the right fish to compare the light sprite rectangles with the
      translucent physical circles. The disks turn from cyan to amber when the center distance reaches
      the sum of radii. Toggle either aid to see that the distance, radius sum and contact reading remain
      available. Bounds overlap shows separated disks with overlapping rectangles, Tangent is the exact
      44-unit contact and Circle overlap is just inside contact. Focus the canvas for shortcuts.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <label for="${prefix}-distance">Distance</label>
      <input id="${prefix}-distance" type="range" min="0" max="160" step="1" value="112" disabled>
      <output id="${prefix}-distance-value" for="${prefix}-distance">112</output>
      <label for="${prefix}-bounds"><input id="${prefix}-bounds" type="checkbox" checked disabled> Sprite bounds</label>
      <label for="${prefix}-circles"><input id="${prefix}-circles" type="checkbox" checked disabled> Collision circles</label>
      <button id="${prefix}-bounds-overlap" type="button" disabled>Bounds overlap</button>
      <button id="${prefix}-tangent" type="button" disabled>Tangent</button>
      <button id="${prefix}-circle-overlap" type="button" disabled>Circle overlap</button>
      <button id="${prefix}-reset" type="button" disabled>Reset</button>
    </div>
    <p id="${prefix}-state">Loading fish\u2026</p>
    <p id="${prefix}-announcement" role="status" class="visually-hidden"></p>`,
  });
  const control = (id) => below.querySelector(`#${prefix}-${id}`);
  const distance = control("distance");
  const distanceValue = control("distance-value");
  const bounds = control("bounds");
  const circles = control("circles");
  const boundsOverlap = control("bounds-overlap");
  const tangent = control("tangent");
  const circleOverlap = control("circle-overlap");
  const reset = control("reset");
  boundsOverlap.textContent = "Bounds overlap";
  tangent.textContent = "Tangent";
  circleOverlap.textContent = "Circle overlap";
  reset.textContent = "Reset";
  const feedback = control("state");
  const announcement = control("announcement");
  const controls = [
    distance, bounds, circles, boundsOverlap, tangent, circleOverlap, reset,
  ];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, fail }) {
      let ready = !demo.load;
      let readout = demo.readout();
      let previousContact = readout.contact;

      function showControls() {
        distance.min = String(readout.distanceMin);
        distance.max = String(readout.distanceMax);
        distance.step = String(readout.distanceStep);
        distance.value = String(readout.distance);
        distanceValue.textContent = String(readout.distance);
        bounds.checked = readout.spriteBounds;
        circles.checked = readout.collisionCircles;
        feedback.textContent = formatState(readout);
      }

      function announceContact(next) {
        if (next === previousContact) return;
        previousContact = next;
        announcement.textContent = `${contactLabels[next] ?? next}.`;
      }

      function apply(action) {
        if (!ready) return;
        update(() => {
          action();
          readout = demo.readout();
          announceContact(readout.contact);
          showControls();
        });
      }

      distance.addEventListener("input", () =>
        apply(() => demo.setDistance(Number(distance.value))), options);
      bounds.addEventListener("change", () =>
        apply(() => demo.setSpriteBounds(bounds.checked)), options);
      circles.addEventListener("change", () =>
        apply(() => demo.setCollisionCircles(circles.checked)), options);
      boundsOverlap.addEventListener("click", () =>
        apply(() => demo.setDistance(70)), options);
      tangent.addEventListener("click", () =>
        apply(() => demo.setDistance(44)), options);
      circleOverlap.addEventListener("click", () =>
        apply(() => demo.setDistance(32)), options);
      reset.addEventListener("click", () => {
        if (!ready) return;
        update(() => {
          demo.reset();
          readout = demo.readout();
          announceContact(readout.contact);
          showControls();
        });
      }, options);

      canvas.addEventListener("keydown", (event) => {
        if (!ready || event.altKey || event.ctrlKey || event.metaKey) return;
        let action;
        let repeatable = false;
        switch (event.key) {
          case "ArrowLeft":
            action = () => demo.setDistance(readout.distance - 1);
            repeatable = true;
            break;
          case "ArrowRight":
            action = () => demo.setDistance(readout.distance + 1);
            repeatable = true;
            break;
          case "b":
          case "B":
            action = () => demo.setSpriteBounds(!readout.spriteBounds);
            break;
          case "c":
          case "C":
            action = () => demo.setCollisionCircles(!readout.collisionCircles);
            break;
          case "1":
            action = () => demo.setDistance(70);
            break;
          case "2":
            action = () => demo.setDistance(44);
            break;
          case "3":
            action = () => demo.setDistance(32);
            break;
          case "r":
          case "R":
            action = () => demo.reset();
            break;
          default:
            return;
        }
        event.preventDefault();
        if (event.repeat && !repeatable) return;
        apply(action);
      }, options);

      if (ready) {
        showControls();
      } else {
        const enabled = [];
        feedback.textContent = "Loading fish\u2026";
        announcement.textContent = "";
        options.signal.addEventListener("abort", () => {
          for (const item of controls) item.disabled = true;
        }, { once: true });
        void demo.load(options.signal).then(() => {
          if (options.signal.aborted) return;
          ready = true;
          readout = demo.readout();
          previousContact = readout.contact;
          enabled.push(...controls);
          for (const item of enabled) item.disabled = false;
          showControls();
          scheduleDraw();
        }).catch((error) => {
          if (options.signal.aborted) return;
          feedback.textContent = "Reopen this lesson to retry.";
          announcement.textContent = "";
          fail(error);
        });
        return panel(enabled);
      }
      return panel(controls);

      function panel(activeControls) {
        return {
          controls: activeControls,
          isAnimating: () => false,
          tick(width, height) {
            if (!ready) return;
            demo.draw(width, height);
            const next = demo.readout();
            if (JSON.stringify(next) !== JSON.stringify(readout)) {
              readout = next;
              announceContact(readout.contact);
              showControls();
            }
          },
        };
      }
    },
  });
}
