// Resizable gallery lesson panel splitter. Pure geometry helpers remain testable.

export const DEFAULT_PANEL_WIDTH = 26 * 16;
export const MIN_PANEL_WIDTH = 17 * 16;
export const MIN_CANVAS_WIDTH = 18 * 16;
export const KEYBOARD_PANEL_STEP = 24;

export function clampPanelWidth(
  width,
  layoutWidth,
  splitterWidth = 0,
  minPanel = MIN_PANEL_WIDTH,
  minCanvas = MIN_CANVAS_WIDTH,
) {
  const max = Math.max(minPanel, layoutWidth - minCanvas - splitterWidth);
  return Math.round(Math.min(Math.max(width, minPanel), max));
}

export function setupPanelResize(document, view = document.defaultView ?? globalThis.window) {
  const layout = document.querySelector?.(".lesson-layout");
  const resizer = document.querySelector?.("#lesson-panel-resizer");
  const panel = document.querySelector?.("#lesson-panel");
  if (!layout?.style || !resizer?.addEventListener || !panel?.getBoundingClientRect) return;

  let requestedWidth;
  let drag = null;

  const layoutWidth = () => layout.getBoundingClientRect?.().width ?? 0;
  const splitterWidth = () => resizer.getBoundingClientRect?.().width ?? 0;
  const panelWidth = () => Math.round(panel.getBoundingClientRect?.().width ?? 0);

  function apply(width) {
    const available = layoutWidth();
    if (available <= 0) return;
    requestedWidth = width;
    const max = Math.max(
      MIN_PANEL_WIDTH,
      available - MIN_CANVAS_WIDTH - splitterWidth(),
    );
    const next = clampPanelWidth(width, available, splitterWidth());
    layout.style.setProperty("--lesson-panel-width", `${next}px`);
    resizer.setAttribute("aria-valuemin", String(MIN_PANEL_WIDTH));
    resizer.setAttribute("aria-valuemax", String(Math.round(max)));
    resizer.setAttribute("aria-valuenow", String(next));
  }

  if (requestedWidth === undefined) {
    const measured = panelWidth();
    requestedWidth = measured > 0 ? measured : DEFAULT_PANEL_WIDTH;
    apply(requestedWidth);
  }

  function finishDrag(event) {
    if (!drag || (event?.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
    drag = null;
  }

  resizer.addEventListener("pointerdown", (event) => {
    if (event.button !== undefined && event.button !== 0) return;
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: panelWidth() || requestedWidth,
    };
    resizer.setPointerCapture?.(event.pointerId);
    event.preventDefault?.();
  });
  resizer.addEventListener("pointermove", (event) => {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
    apply(drag.startWidth + (drag.startX - event.clientX));
  });
  resizer.addEventListener("pointerup", finishDrag);
  resizer.addEventListener("pointercancel", finishDrag);
  resizer.addEventListener("lostpointercapture", finishDrag);

  resizer.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? KEYBOARD_PANEL_STEP * 4 : KEYBOARD_PANEL_STEP;
    const current = panelWidth() || requestedWidth || DEFAULT_PANEL_WIDTH;
    let next;
    switch (event.key) {
      case "ArrowLeft":
        next = current + step;
        break;
      case "ArrowRight":
        next = current - step;
        break;
      case "Home":
        next = MIN_PANEL_WIDTH;
        break;
      case "End":
        next = layoutWidth();
        break;
      default:
        return;
    }
    event.preventDefault?.();
    apply(next);
  });

  resizer.addEventListener("dblclick", () => apply(DEFAULT_PANEL_WIDTH));
  view?.addEventListener?.("resize", () => apply(requestedWidth ?? DEFAULT_PANEL_WIDTH));
}
