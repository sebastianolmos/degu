import catalog from "../../demos/shared/catalog.json" with { type: "json" };

const defaultScene = "surface-clear";
const browserClients = new Map([["rust", "rust-wasm"], ["typescript", "typescript"]]);

function galleryHref(mode, scene) {
  return scene === defaultScene ? `?mode=${mode}` : `?mode=${mode}&scene=${scene}`;
}

export function configureNavigation(document, search) {
  const params = new URLSearchParams(search);
  const mode = params.get("mode") ?? "rust";
  const sceneMode = browserClients.has(mode) ? mode : "rust";
  const lessons = catalog.filter(({ clients }) => clients.includes(browserClients.get(sceneMode)));
  const requestedScene = params.get("scene");
  const scene = lessons.find(({ key }) => key === requestedScene)?.key ?? defaultScene;

  for (const [clientMode, client] of browserClients) {
    const link = document.querySelector(`#${clientMode}-mode`);
    const supportsScene = catalog.some(({ key, clients }) => key === scene && clients.includes(client));
    link.href = galleryHref(clientMode, supportsScene ? scene : defaultScene);
    if (clientMode === mode) link.setAttribute("aria-current", "page");
  }

  document.querySelector("#scene-nav").replaceChildren(...lessons.map(({ key, title }) => {
    const link = document.createElement("a");
    link.id = `${key}-scene`;
    link.href = galleryHref(sceneMode, key);
    link.textContent = title;
    if (key === scene) link.setAttribute("aria-current", "page");
    return link;
  }));

  return { mode, scene };
}
