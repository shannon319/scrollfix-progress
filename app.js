"use strict";

const TABS = [
  { id: "done-this-week", label: "Done this week" },
  { id: "next-week", label: "Next week" },
  { id: "needs-your-decision", label: "Needs your decision" },
  { id: "all-done", label: "All done so far" },
  { id: "log", label: "Log" }
];

const TAB_IDS = new Set(TABS.map((tab) => tab.id));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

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

function tagHtml(tag) {
  if (tag === "updated") return '<span class="tag">Updated</span> ';
  if (tag === "new") return '<span class="tag">New</span> ';
  return "";
}

function itemHtml(item) {
  const links = item.links || [];
  const tag = tagHtml(item.tag);
  if (links.length === 1 && item.text === links[0].label) {
    return `<li>${tag}${linkHtml(links[0].url, links[0].label)}</li>`;
  }
  const nested = links.length
    ? `<ul class="bullets">${links.map((link) => `<li>${linkHtml(link.url, link.label)}</li>`).join("")}</ul>`
    : "";
  return `<li>${tag}${esc(item.text || "")}${nested}</li>`;
}

function channelsHtml(channels) {
  return (channels || []).map((group) => `
    <section class="channel">
      <h3>${esc(group.channel)}</h3>
      <ul class="plain">${(group.items || []).map(itemHtml).join("")}</ul>
    </section>`).join("");
}

function renderDoneThisWeek() {
  const channels = (progress.views && progress.views.done_this_week) || [];
  if (!channels.length) return '<p class="empty">Nothing finished this week.</p>';
  return channelsHtml(channels);
}

function renderNextWeek() {
  const items = (progress.views && progress.views.next_week) || [];
  if (!items.length) return '<p class="empty">Nothing listed for next week.</p>';
  return `<ul class="plain next-list">${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
}

function renderDecisions() {
  const items = (progress.views && progress.views.decisions) || [];
  if (!items.length) return '<p class="empty">Nothing waiting on you.</p>';
  return `<ul class="plain next-list">${items.map((item) => {
    const links = (item.links || []).map((link) => ` ${linkHtml(link.url, link.label)}`).join("");
    return `<li>${esc(item.text || "")}${links}</li>`;
  }).join("")}</ul>`;
}

function renderAllDone() {
  const weeks = (progress.views && progress.views.all_done) || [];
  if (!weeks.length) return '<p class="empty">Nothing finished yet.</p>';
  return weeks.map((week) => `
    <section class="week">
      <h3 class="week-label">${esc(week.label)}</h3>
      ${channelsHtml(week.channels)}
    </section>`).join("");
}

function workstreamById(id) {
  if (!id || !progress) return null;
  return (progress.workstreams || []).find((item) => item.id === id) || null;
}

function renderLog() {
  const entries = progress.log || [];
  if (!entries.length) return '<p class="empty">No activity yet.</p>';
  return `<div class="stack">${entries.map((entry) => {
    const dateLabel = entry.date ? formatDate(entry.date) : "";
    const time = entry.date && dateLabel
      ? `<time datetime="${esc(entry.date)}">${esc(dateLabel)}</time>`
      : "";
    const name = workstreamById(entry.workstream)?.name || "";
    const meta = (time || name) ? `<p class="meta-line">${time}${name ? ` ${esc(name)}` : ""}</p>` : "";
    const links = (entry.links || []).map((link) => `<li>${linkHtml(link.url, link.label)}</li>`).join("");
    const list = links ? `<ul class="log-links">${links}</ul>` : "";
    return `<article class="card log-entry">${meta}<h3>${esc(entry.title)}</h3><p class="summary">${esc(entry.summary || "")}</p>${list}</article>`;
  }).join("")}</div>`;
}

function routeFromHash() {
  const raw = (location.hash || "").replace(/^#/, "");
  return { tab: TAB_IDS.has(raw) ? raw : "done-this-week" };
}

function render() {
  const meta = progress.meta || {};
  const title = meta.title || "ScrollFix progress";
  document.title = title;
  if (!location.hash) history.replaceState(null, "", "#done-this-week");
  const updated = meta.last_updated || "";
  const friendly = formatDate(updated) || updated;
  const headerLinks = ((progress.about && progress.about.links) || [])
    .map((link) => linkHtml(link.url, link.label))
    .join("");

  const tabs = TABS.map((tab) => `<button type="button" role="tab" id="tab-${tab.id}" data-tab="${tab.id}" aria-controls="panel-${tab.id}" aria-selected="false">${esc(tab.label)}</button>`).join("");

  const panels = [
    ["done-this-week", "Done this week", renderDoneThisWeek()],
    ["next-week", "Next week", renderNextWeek()],
    ["needs-your-decision", "Needs your decision", renderDecisions()],
    ["all-done", "All done so far", renderAllDone()],
    ["log", "Log", renderLog()]
  ].map(([id, label, body]) => `
    <section class="panel" id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" tabindex="-1" hidden>
      <h2 class="sr-only">${label}</h2>
      ${body}
    </section>`).join("");

  document.getElementById("app").innerHTML = `
    <header>
      <div class="header-row">
        <h1>${esc(title)}</h1>
        <p class="updated">Last updated <time datetime="${esc(updated)}">${esc(friendly)}</time></p>
      </div>
      <p class="header-links">${headerLinks}</p>
      <div class="tabs" role="tablist" aria-label="Sections">${tabs}</div>
    </header>
    ${panels}
  `;
  applyRoute(routeFromHash(), false);
}

function applyRoute(route, focusPanel) {
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = button.getAttribute("data-tab") === route.tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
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
    const tab = event.target.closest("[data-tab]");
    if (tab) go(tab.getAttribute("data-tab"), true);
  });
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
