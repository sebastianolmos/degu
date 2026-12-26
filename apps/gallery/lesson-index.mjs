import { indexHref, lessonHref } from "./navigation.mjs";

const topics = new Map([
  ["window", "Surfaces"],
  ["color", "Vertex colors"],
  ["mesh", "Geometry and meshes"],
  ["debug", "Geometry inspection"],
  ["scene", "Transforms and animation"],
  ["input", "Input and focus"],
  ["camera", "Cameras"],
  ["UI", "Interactive controls"],
  ["resources", "Textures and resources"],
  ["alpha", "Sprites and transparency"],
]);

function lessonTopic({ tags }) {
  return tags.find((tag) => topics.has(tag)) ?? "other";
}

function topicTitle(topic) {
  return topics.get(topic) ?? "Other lessons";
}

function matchesQuery({ step, title, tags }, topic, query) {
  const words = `${title} ${tags.join(" ")} ${topicTitle(topic)}`.toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every((term) =>
    /^#?\d+$/.test(term) ? Number(term.replace("#", "")) === Number(step) : words.includes(term));
}

export function mountIndex(document, history, { lessons, mode, query, topic }) {
  const groups = new Map();
  for (const lesson of lessons) {
    const key = lessonTopic(lesson);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(lesson);
  }

  const topicFilter = groups.has(topic) ? topic : "";
  const input = document.querySelector("#lesson-search");
  const topicNav = document.querySelector("#topic-nav");
  const results = document.querySelector("#lesson-results");
  const feedback = document.querySelector("#search-feedback");
  input.value = query ?? "";
  const links = [["", "All topics"], ...Array.from(groups.keys(), (key) => [key, topicTitle(key)])]
    .map(([key, title]) => {
      const link = document.createElement("a");
      link.textContent = title;
      if (key === topicFilter) link.setAttribute("aria-current", "page");
      return { key, link };
    });
  topicNav.replaceChildren(...links.map(({ link }) => link));

  function render() {
    const query = input.value.trim();
    for (const { key, link } of links) link.href = indexHref(mode, key, query);
    const sections = [];
    let count = 0;
    for (const [key, group] of groups) {
      if (topicFilter && key !== topicFilter) continue;
      const matches = group.filter((lesson) => matchesQuery(lesson, key, query));
      if (!matches.length) continue;
      count += matches.length;
      const section = document.createElement("section");
      const heading = document.createElement("h2");
      heading.textContent = topicTitle(key);
      const list = document.createElement("ul");
      list.className = "lesson-list";
      for (const { key: scene, step, title, description } of matches) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = lessonHref(mode, scene);
        link.textContent = `${step} · ${title}`;
        const summary = document.createElement("p");
        summary.textContent = description;
        item.append(link, summary);
        list.append(item);
      }
      section.append(heading, list);
      sections.push(section);
    }
    results.replaceChildren(...sections);
    feedback.textContent = count ? `${count} ${count === 1 ? "lesson" : "lessons"}` :
      "No lessons match your search.";
  }

  input.addEventListener("input", () => {
    history.replaceState(null, "", indexHref(mode, topicFilter, input.value.trim()));
    render();
  });
  render();
}
