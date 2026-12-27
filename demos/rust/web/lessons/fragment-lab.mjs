import { mountCanvasDemo } from "../canvas-host.mjs";
import { attachCodeHighlighting } from "../code-editor.mjs";
import { prepareLessonPanel } from "../lesson-panel.mjs";
import { tokenizeWgsl } from "../wgsl-highlight.mjs";

const prefix = "fragment-lab";

export function adaptRustDemo(demo) {
  return {
    setSplit: (value) => demo.set_split(value),
    applyFragmentSource: async (source) => JSON.parse(await demo.apply_fragment_source(source)),
    readout: () => JSON.parse(demo.readout()),
    examples: () => JSON.parse(demo.examples()),
    draw: (width, height) => demo.draw(width, height),
    dispose: () => demo.free(),
  };
}

const stateLabels = {
  applied: "Applied",
  draft: "Draft",
  pending: "Compiling…",
  rejected: "Rejected",
};

function diagnosticText(diagnostic) {
  if (!diagnostic) return "";
  const location = diagnostic.location
    ? ` at line ${diagnostic.location.line}, column ${diagnostic.location.column}`
    : "";
  return `${diagnostic.code} (${diagnostic.phase})${location}: ${diagnostic.message}`;
}

export function mountPanel(mount) {
  const { below, canvas, status } = prepareLessonPanel({
    title: "Fragment lab",
    label: "A centered opaque square split between amber and turquoise by editable WGSL",
    description: `${prefix}-instructions`,
    surfaceClass: "fragment-lab-surface",
    before: `<p id="${prefix}-instructions">Interpolated UVs arrive at the editable fragment shader.
      The uniform split moves the vertical boundary between amber on the left and turquoise on the right.
      Change Split without recompiling, edit the WGSL and apply it, or try an invalid edit to see the
      last valid material stay on screen. Apply starter restores the original source at the current split.</p>`,
    after: `<div class="controls" id="${prefix}-controls">
      <label for="${prefix}-split">Split</label>
      <input id="${prefix}-split" type="range" min="0" max="100" step="1" value="50" disabled>
      <output id="${prefix}-split-value" for="${prefix}-split">50%</output>
      <label for="${prefix}-source">WGSL fragment shader</label>
      <div class="fragment-lab-editor">
        <pre id="${prefix}-highlight" class="wgsl-highlight" aria-hidden="true"></pre>
        <textarea id="${prefix}-source" rows="12" spellcheck="false" wrap="soft" disabled></textarea>
      </div>
      <div class="fragment-lab-examples" id="${prefix}-examples">
        <span id="${prefix}-examples-label">Examples</span>
        <div class="fragment-lab-example-list" id="${prefix}-example-list" role="group" aria-labelledby="${prefix}-examples-label"></div>
      </div>
      <p id="${prefix}-example-description" class="fragment-lab-example-description" aria-live="polite"></p>
      <button id="${prefix}-apply" type="button" disabled>Apply shader</button>
      <button id="${prefix}-starter" type="button" disabled>Apply starter</button>
    </div>
    <p id="${prefix}-state" role="status">Starting…</p>
    <pre id="${prefix}-diagnostic" aria-live="polite"></pre>`,
  });
  const control = (name) => below.querySelector(`#${prefix}-${name}`);
  const split = control("split");
  const splitValue = control("split-value");
  const editor = control("source");
  const highlightNode = control("highlight");
  const apply = control("apply");
  const starter = control("starter");
  const feedback = control("state");
  const diagnosticNode = control("diagnostic");
  const exampleList = control("example-list");
  const exampleDescription = control("example-description");
  const controls = [split, editor, apply, starter];

  return mountCanvasDemo({
    canvas, status, mount,
    connect(demo, { options, update, scheduleDraw, fail }) {
      let readout = demo.readout();
      let appliedText = readout.appliedSource ?? readout.starterSource;
      let phase = readout.state === "rejected" ? "rejected" :
        readout.state === "pending" ? "pending" : "applied";
      let diagnostic = readout.diagnostic ?? undefined;
      let requestId = 0;
      const exampleData = demo.examples?.();
      const examples = Array.isArray(exampleData) ? exampleData : [];
      const exampleButtons = [];
      let selectedExample;
      editor.value = readout.starterSource;
      const highlighting = attachCodeHighlighting({
        textarea: editor,
        highlight: highlightNode,
        tokenize: tokenizeWgsl,
        classPrefix: "wgsl-",
        signal: options.signal,
      });

      function setExampleSelection(id) {
        selectedExample = id;
        for (const [exampleId, button] of exampleButtons) {
          button.setAttribute("aria-pressed", String(exampleId === id));
        }
      }

      for (const example of examples) {
        const button = document.createElement("button");
        button.setAttribute("type", "button");
        button.setAttribute("id", `${prefix}-example-${example.id}`);
        button.setAttribute("aria-pressed", "false");
        button.textContent = example.title;
        button.addEventListener("click", () => {
          if (options.signal.aborted) return;
          try {
            editor.value = example.source;
            diagnostic = undefined;
            highlighting.update();
            updateDraftState();
            exampleDescription.textContent = example.description;
            setExampleSelection(example.id);
          } catch (error) {
            fail(error);
          }
        }, options);
        exampleList.append(button);
        exampleButtons.push([example.id, button]);
        controls.push(button);
      }

      function refresh() {
        readout = demo.readout();
      }

      function showControls() {
        const min = Math.round(readout.splitMin * 100);
        const max = Math.round(readout.splitMax * 100);
        const step = Math.max(1, Math.round(readout.splitStep * 100));
        split.min = String(min);
        split.max = String(max);
        split.step = String(step);
        const percent = Math.round(readout.split * 100);
        split.value = String(percent);
        splitValue.textContent = `${percent}%`;
        feedback.textContent = `${stateLabels[phase]} · Split ${percent}%`;
        diagnosticNode.textContent = diagnosticText(diagnostic);
      }

      function setState(action, draw = false) {
        if (options.signal.aborted) return;
        try {
          action();
          if (draw) scheduleDraw();
        } catch (error) {
          fail(error);
        }
      }

      function requestApply(source) {
        const token = ++requestId;
        setState(() => {
          phase = "pending";
          diagnostic = undefined;
          showControls();
        });
        Promise.resolve(demo.applyFragmentSource(source)).then((result) => {
          if (options.signal.aborted || token !== requestId) return;
          setState(() => {
            refresh();
            if (result.status === "installed") {
              appliedText = source;
              phase = editor.value === appliedText ? "applied" : "draft";
              diagnostic = undefined;
            } else if (result.status === "rejected") {
              phase = "rejected";
              diagnostic = result.diagnostic;
            } else {
              phase = editor.value === appliedText ? "applied" : "draft";
              diagnostic = readout.diagnostic ?? undefined;
            }
            showControls();
          }, result.status === "installed");
        }).catch((error) => {
          if (options.signal.aborted || token !== requestId) return;
          fail(error);
        });
      }

      function updateDraftState() {
        if (options.signal.aborted || phase === "pending") return;
        try {
          if (editor.value === appliedText) {
            phase = "applied";
            diagnostic = undefined;
          } else {
            phase = "draft";
          }
          showControls();
        } catch (error) {
          fail(error);
        }
      }

      editor.addEventListener("input", () => {
        if (selectedExample) {
          const current = examples.find((example) => example.id === selectedExample);
          if (current && editor.value !== current.source) setExampleSelection(undefined);
        }
        updateDraftState();
      }, options);

      split.addEventListener("input", () => update(() => {
        if (!demo.setSplit(Number(split.value) / 100)) {
          showControls();
          return;
        }
        refresh();
        showControls();
      }), options);
      apply.addEventListener("click", () => requestApply(editor.value), options);
      starter.addEventListener("click", () => {
        const source = readout.starterSource;
        setState(() => {
          editor.value = source;
          highlighting.update();
          exampleDescription.textContent = "";
          setExampleSelection(undefined);
        });
        requestApply(source);
      }, options);

      showControls();
      return {
        controls,
        tick(width, height) {
          demo.draw(width, height);
        },
      };
    },
  });
}
