import catalog from "../../demos/shared/catalog.json" with { type: "json" };

const defaultScene = "surface-clear";
const browserClients = new Map([["rust", "rust-wasm"], ["typescript", "typescript"]]);

export function lessonHref(mode, scene) {
  const params = new URLSearchParams({ mode });
  if (scene !== defaultScene) params.set("scene", scene);
  return `?${params}`;
}

export function indexHref(mode, topic = "", query = "") {
  const params = new URLSearchParams({ view: "index" });
  if (mode !== "rust") params.set("mode", mode);
  if (topic) params.set("topic", topic);
  if (query) params.set("q", query);
  return `?${params}`;
}

export function configureNavigation(document, search) {
  const params = new URLSearchParams(search);
  const mode = params.get("mode") ?? "rust";
  const client = browserClients.get(mode);
  const lessons = catalog.filter((lesson) => lesson.clients.includes(client ?? "rust-wasm"));
  const isIndex = params.get("view") === "index" || !(params.has("mode") || params.has("scene"));
  document.querySelector("#catalog-view").hidden = !isIndex;
  document.querySelector("#lesson-view").hidden = isIndex;
  if (isIndex) {
    return { view: "index", mode: client ? mode : "rust", lessons, topic: params.get("topic"), query: params.get("q") };
  }

  const lesson = lessons.find(({ key }) => key === params.get("scene")) ?? lessons.find(({ key }) => key === defaultScene);
  const { key: scene, title, step } = lesson;
  document.title = `DEGU | ${title}`;
  document.querySelector("#lesson-title").textContent = title;
  document.querySelector("#lesson-step").textContent = `Lesson ${step}`;
  document.querySelector("#back-to-index").href = indexHref(client ? mode : "rust");
  for (const [otherMode, otherClient] of browserClients) {
    const link = document.querySelector(`#${otherMode}-mode`);
    link.href = lessonHref(otherMode, lesson.clients.includes(otherClient) ? scene : defaultScene);
    if (otherMode === mode) link.setAttribute("aria-current", "page");
  }

  const index = lessons.indexOf(lesson);
  for (const [direction, neighbor, label] of [
    ["previous", lessons[index - 1], "Previous"],
    ["next", lessons[index + 1], "Next"],
  ]) {
    const link = document.querySelector(`#${direction}-lesson`);
    link.hidden = !neighbor;
    if (neighbor) {
      link.href = lessonHref(client ? mode : "rust", neighbor.key);
      link.textContent = `${label}: ${neighbor.title}`;
    }
  }
  return { view: "lesson", mode, scene };
}
