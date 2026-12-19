const directions = new Map([
  ["left", [-1, 0]], ["up", [0, 1]], ["down", [0, -1]], ["right", [1, 0]],
]);

export const extentControlMarkup = `
  <label id="extent-control" for="extent">Render size
    <select id="extent" disabled>
      <option value="canvas">Canvas size</option>
      <option value="width">Zero width</option>
      <option value="height">Zero height</option>
    </select>
  </label>
`;

export function setupRange(input, [min, value, max, step = 1]) {
  Object.assign(input, { min: String(min), max: String(max), step: String(step), value: String(value) });
}

export function bindMovement(canvas, buttons, move, { options, update }) {
  for (const button of buttons) {
    button.addEventListener("click", () => update(() => move(...directions.get(button.value))), options);
  }
  canvas.addEventListener("keydown", (event) => {
    if (!event.key.startsWith("Arrow") || event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = directions.get(event.key.slice(5).toLowerCase());
    if (!direction) return;
    event.preventDefault();
    if (!event.repeat) update(() => move(...direction));
  }, options);
}
