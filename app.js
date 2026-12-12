"use strict";

const TABS = [
  { id: "accomplished", label: "Accomplished" },
  { id: "in-progress", label: "In progress" },
  { id: "needs-a-decision", label: "Needs a decision" },
  { id: "up-next", label: "Up next" },
  { id: "log", label: "Log" }
];

const CHIPS = [
  { id: "done", label: "Done", tab: "accomplished" },
  { id: "in-progress", label: "In progress", tab: "in-progress" },
  { id: "needs-a-decision", label: "Needs a decision", tab: "needs-a-decision" },
  { id: "planned", label: "Planned", tab: "up-next" }
];

const TAB_IDS = new Set(TABS.map((tab) => tab.id));
const CHIP_IDS = new Set(CHIPS.map((chip) => chip.id));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const STATUS_BY_CHIP = {
  done: "done",
  "in-progress": "in progress",
  "needs-a-decision": "needs a decision",
  planned: "planned"
};

let progress = null;
let focusOnApply = false;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function formatDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!match) return null;
  const month = MONTHS[Number(match[2]) - 1];
  if (!month) return null;
  return `${month} ${Number(match[3])}, ${match[1]}`;
}

function safeUrl(url) {
  try {
    const parsed = new URL(url, location.href);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.href;
  } catch (_) {
    return null;
  }
  return null;
}

function linkHtml(href, label) {
  const safe = safeUrl(href);
  const text = esc(label || href || "Link");
  if (!safe) return text;
  const external = new URL(safe).origin !== location.origin;
  const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
  return `<a href="${esc(safe)}"${attrs}>${text}</a>`;
}

function bulletsHtml(bullets) {
  if (!bullets || !bullets.length) return "";
  const items = bullets.map((bullet) => {
    const inner = bullet.url ? linkHtml(bullet.url, bullet.text) : esc(bullet.text);
    return `<li>${inner}</li>`;
  });
  return `<ul class="bullets">${items.join("")}</ul>`;
}

function linksHtml(links, className) {
  if (!links || !links.length) return "";
  const items = links.map((link) => `<li>${linkHtml(link.url, link.label)}</li>`);
  return `<ul class="${className}">${items.join("")}</ul>`;
}

function workstreamById(id) {
  if (!id || !progress) return null;
  return (progress.workstreams || []).find((item) => item.id === id) || null;
}

function routeFromHash() {
  const raw = (location.hash || "").replace(/^#/, "");
  const [tab, filter] = raw.split("/");
  return {
    tab: TAB_IDS.has(tab) ? tab : "accomplished",
    filter: tab === "log" && CHIP_IDS.has(filter) ? filter : ""
  };
}

function chipForTab(tabId) {
  return CHIPS.find((chip) => chip.tab === tabId)?.id || "";
}

function cardHtml(title, extra, body, href) {
  const heading = href ? linkHtml(href, title) : esc(title);
  return `<article class="card"><div class="card-top"><h3>${heading}</h3>${extra || ""}</div>${body}</article>`;
}

function renderAccomplishments() {
  const items = progress.accomplishments || [];
  if (!items.length) return '<p class="empty">Nothing accomplished yet.</p>';
  return `<div class="stack">${items.map((item) => {
    const note = item.note ? `<p class="note">${esc(item.note)}</p>` : "";
    return cardHtml(item.title, note, bulletsHtml(item.bullets), item.href);
  }).join("")}</div>`;
}

function renderWorkstreamCards(status) {
  const items = (progress.workstreams || []).filter((item) => item.status === status);
  if (!items.length) return '<p class="empty">Nothing here.</p>';
  return `<div class="stack">${items.map((item) => {
    const pill = `<span class="pill">${esc(item.status)}</span>`;
    return cardHtml(item.name, pill, bulletsHtml(item.bullets));
  }).join("")}</div>`;
}

function renderDecisions() {
  const items = progress.decisions || [];
  if (!items.length) return '<p class="empty">Nothing needs a decision.</p>';
  return `<div class="stack">${items.map((item) => {
    const body = item.bullets && item.bullets.length
      ? bulletsHtml(item.bullets)
      : `<p class="summary">${esc(item.summary || "")}</p>`;
    return cardHtml(item.title, '<span class="pill">Needs a decision</span>', body);
  }).join("")}</div>`;
}

function renderLog(filter) {
  const status = STATUS_BY_CHIP[filter] || "";
  const entries = (progress.log || []).filter((entry) => {
    if (!status) return true;
    return workstreamById(entry.workstream)?.status === status;
  });
  if (!entries.length) return '<p class="empty">Nothing in this filter.</p>';
  return `<div class="stack">${entries.map((entry) => {
    const dateLabel = entry.date ? formatDate(entry.date) : "";
    const time = entry.date && dateLabel
      ? `<time datetime="${esc(entry.date)}">${esc(dateLabel)}</time>`
      : "";
    const name = workstreamById(entry.workstream)?.name;
    const tag = name ? `<span class="pill">${esc(name)}</span>` : "";
    const meta = (time || tag) ? `<p class="meta-line">${time}${tag ? ` ${tag}` : ""}</p>` : "";
    return `<article class="card log-entry">${meta}<h3>${esc(entry.title)}</h3><p class="summary">${esc(entry.summary || "")}</p>${linksHtml(entry.links, "log-links")}</article>`;
  }).join("")}</div>`;
}

function render() {
  const meta = progress.meta || {};
  const title = meta.title || "ScrollFix progress";
  document.title = title;
  if (!location.hash) history.replaceState(null, "", "#accomplished");
  const updated = meta.last_updated || "";
  const friendly = formatDate(updated) || updated;
  const aboutLinks = (progress.about && progress.about.links) || [];
  const headerLinks = aboutLinks.map((link) => linkHtml(link.url, link.label)).join("");

  const chips = CHIPS.map((chip) => `<button type="button" data-chip="${esc(chip.id)}">${esc(chip.label)}</button>`).join("");
  const tabs = TABS.map((tab) => `<button type="button" role="tab" id="tab-${esc(tab.id)}" data-tab="${esc(tab.id)}" aria-controls="panel-${esc(tab.id)}" aria-selected="false">${esc(tab.label)}</button>`).join("");

  const panels = [
    ["accomplished", "Accomplished", renderAccomplishments()],
    ["in-progress", "In progress", renderWorkstreamCards("in progress")],
    ["needs-a-decision", "Needs a decision", renderDecisions()],
    ["up-next", "Up next", renderWorkstreamCards("planned")],
    ["log", "Log", ""]
  ].map(([id, label, body]) => `
    <section class="panel" id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" tabindex="-1" hidden>
      <h2 class="sr-only">${label}</h2>
      <div data-panel-body="${id}">${body}</div>
    </section>`).join("");

  document.getElementById("app").innerHTML = `
    <header>
      <div class="header-row">
        <h1>${esc(title)}</h1>
        <p class="updated">Last updated <time datetime="${esc(updated)}">${esc(friendly)}</time></p>
      </div>
      <p class="header-links">${headerLinks}</p>
      <div class="chips" role="group" aria-label="Filter by status">${chips}</div>
      <div class="tabs" role="tablist" aria-label="Sections">${tabs}</div>
    </header>
    ${panels}
  `;
  applyRoute(routeFromHash(), false);
}

function applyRoute(route, focusPanel) {
  const logBody = document.querySelector('[data-panel-body="log"]');
  if (logBody) logBody.innerHTML = renderLog(route.filter);

  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = button.getAttribute("data-tab") === route.tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });

  const activeChip = route.tab === "log" ? route.filter : chipForTab(route.tab);
  document.querySelectorAll("[data-chip]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.getAttribute("data-chip") === activeChip));
  });

  document.querySelectorAll(".panel").forEach((panel) => {
    panel.hidden = panel.id !== `panel-${route.tab}`;
  });

  if (focusPanel) {
    const panel = document.getElementById(`panel-${route.tab}`);
    if (panel) panel.focus();
  }
}

function go(hash, focusPanel) {
  const next = hash.startsWith("#") ? hash : `#${hash}`;
  focusOnApply = focusPanel;
  if (location.hash === next) applyRoute(routeFromHash(), focusPanel);
  else location.hash = next;
}

function bind() {
  const app = document.getElementById("app");
  app.addEventListener("click", (event) => {
    const chip = event.target.closest("[data-chip]");
    if (chip) {
      const status = chip.getAttribute("data-chip");
      const route = routeFromHash();
      if (route.tab === "log") {
        go(route.filter === status ? "log" : `log/${status}`, false);
        return;
      }
      const target = CHIPS.find((item) => item.id === status);
      if (target) go(target.tab, true);
      return;
    }
    const tab = event.target.closest("[data-tab]");
    if (tab) go(tab.getAttribute("data-tab"), true);
  });

  const tablist = () => app.querySelector('[role="tablist"]');
  app.addEventListener("keydown", (event) => {
    if (!event.target.closest("[data-tab]")) return;
    const buttons = [...app.querySelectorAll("[data-tab]")];
    const index = buttons.indexOf(event.target);
    if (index < 0) return;
    let next = null;
    if (event.key === "ArrowRight") next = buttons[(index + 1) % buttons.length];
    if (event.key === "ArrowLeft") next = buttons[(index - 1 + buttons.length) % buttons.length];
    if (event.key === "Home") next = buttons[0];
    if (event.key === "End") next = buttons[buttons.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
    go(next.getAttribute("data-tab"), false);
  });
  tablist();
}

async function main() {
  bind();
  window.addEventListener("hashchange", () => {
    const focus = focusOnApply;
    focusOnApply = false;
    applyRoute(routeFromHash(), focus);
  });
  const app = document.getElementById("app");
  try {
    const response = await fetch("data/progress.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    progress = await response.json();
    render();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<p class="empty">Could not load progress data.</p><p>Read <a href="progress.md">progress.md</a> or <a href="data/progress.json">data/progress.json</a>.</p>`;
  }
}

main();
