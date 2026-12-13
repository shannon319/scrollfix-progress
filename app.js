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
let competitors = { weeks: [] };
let weekly = { weeks: [] };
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
  if (raw === "competitors" || raw.startsWith("competitors/")) {
    return { section: "competitors", tab: "done-this-week" };
  }
  if (raw === "weekly" || raw.startsWith("weekly/")) {
    return { section: "weekly", tab: "done-this-week" };
  }
  return { section: "progress", tab: TAB_IDS.has(raw) ? raw : "done-this-week" };
}

function inlineHtml(text) {
  const parts = [];
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let last = 0;
  let match;
  while ((match = pattern.exec(text))) {
    parts.push(esc(text.slice(last, match.index)));
    parts.push(linkHtml(match[2], match[1]));
    last = match.index + match[0].length;
  }
  parts.push(esc(text.slice(last)));
  return parts.join("");
}

function renderSweepBody(markdown) {
  const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
  let html = "";
  let inList = false;
  const closeList = () => {
    if (!inList) return;
    html += "</ul>";
    inList = false;
  };
  for (const line of lines) {
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (line.startsWith("### ")) {
      closeList();
      html += `<h3>${inlineHtml(line.slice(4))}</h3>`;
      continue;
    }
    if (line.trim() === "What's new") {
      closeList();
      html += "<h4>What's new</h4>";
      continue;
    }
    if (line.startsWith("- ")) {
      if (!inList) {
        html += '<ul class="plain">';
        inList = true;
      }
      html += `<li>${inlineHtml(line.slice(2))}</li>`;
      continue;
    }
    closeList();
    html += `<p>${inlineHtml(line)}</p>`;
  }
  closeList();
  return html;
}

function renderTable(block) {
  const caption = block.caption ? `<caption>${esc(block.caption)}</caption>` : "";
  const head = (block.headers || []).map((cell) => `<th>${esc(cell)}</th>`).join("");
  const body = (block.rows || []).map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`).join("");
  return `<div class="table-wrap"><table>${caption}<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderReportBlock(block) {
  if (!block) return "";
  if (block.type === "heading") return `<h4>${esc(block.text)}</h4>`;
  if (block.type === "text" || block.type === "note") return `<p>${esc(block.text)}</p>`;
  if (block.type === "items") {
    const items = (block.items || []).map((item) => {
      const links = (item.links || []).map((link) => `<li>${linkHtml(link.url, link.label)}</li>`).join("");
      const nested = links ? `<ul class="bullets">${links}</ul>` : "";
      return `<li>${esc(item.text || "")}${nested}</li>`;
    }).join("");
    return `<ul class="plain">${items}</ul>`;
  }
  if (block.type === "ordered") {
    return `<ol class="plain">${(block.items || []).map((text) => `<li>${esc(text)}</li>`).join("")}</ol>`;
  }
  if (block.type === "table") return renderTable(block);
  return "";
}

function renderWeekly() {
  const weeks = [...((weekly && weekly.weeks) || [])].sort((a, b) => String(b.start || b.date || "").localeCompare(String(a.start || a.date || "")));
  if (!weeks.length) return '<p class="empty">No weekly reports yet.</p>';
  return weeks.map((week) => `
    <article class="week-report">
      <h2>${esc(week.label || week.title || "Weekly report")}</h2>
      ${(week.sections || []).map((section) => `
        <section class="report-section">
          <h3>${esc(section.title || "")}</h3>
          ${(section.blocks || []).map(renderReportBlock).join("")}
        </section>`).join("")}
    </article>`).join("");
}

function renderCompetitors() {
  const weeks = [...((competitors && competitors.weeks) || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  if (!weeks.length) return '<p class="empty">No competitor sweeps yet.</p>';
  return weeks.map((week, index) => `
    <details class="sweep" ${index === 0 ? "open" : ""}>
      <summary>${esc(week.title || week.date || "Weekly sweep")}</summary>
      ${renderSweepBody(week.body)}
    </details>`).join("");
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
    <nav class="site-nav" aria-label="Site">
      <a href="#done-this-week" data-section="progress">Progress</a>
      <a href="#competitors" data-section="competitors">Competitor analysis</a>
      <a href="#weekly" data-section="weekly">Weekly report</a>
    </nav>
    <header>
      <div class="header-row">
        <h1>${esc(title)}</h1>
        <p class="updated">Last updated <time datetime="${esc(updated)}">${esc(friendly)}</time></p>
      </div>
      <p class="header-links">${headerLinks}</p>
      <div class="tabs" id="progress-tabs" role="tablist" aria-label="Sections">${tabs}</div>
    </header>
    <div id="progress-view">${panels}</div>
    <div id="competitor-view" hidden>${renderCompetitors()}</div>
    <div id="weekly-view" hidden>${renderWeekly()}</div>
  `;
  applyRoute(routeFromHash(), false);
}

function applyRoute(route, focusPanel) {
  const section = route.section || "progress";
  const progressView = document.getElementById("progress-view");
  const competitorView = document.getElementById("competitor-view");
  const weeklyView = document.getElementById("weekly-view");
  const tabs = document.getElementById("progress-tabs");
  if (progressView) progressView.hidden = section !== "progress";
  if (competitorView) competitorView.hidden = section !== "competitors";
  if (weeklyView) weeklyView.hidden = section !== "weekly";
  if (tabs) tabs.hidden = section !== "progress";
  document.querySelectorAll("[data-section]").forEach((link) => {
    if (link.getAttribute("data-section") === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const onProgress = section === "progress";
  document.querySelectorAll("[data-tab]").forEach((button) => {
    const selected = onProgress && button.getAttribute("data-tab") === route.tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.hidden = !onProgress || panel.id !== `panel-${route.tab}`;
  });
  if (focusPanel) {
    const panel = section === "competitors"
      ? competitorView
      : section === "weekly"
        ? weeklyView
        : document.getElementById(`panel-${route.tab}`);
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
    const sectionLink = event.target.closest("[data-section]");
    if (sectionLink) {
      event.preventDefault();
      const section = sectionLink.getAttribute("data-section");
      if (section === "competitors") go("competitors", true);
      else if (section === "weekly") go("weekly", true);
      else if (routeFromHash().section !== "progress") go("done-this-week", true);
      return;
    }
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
    try {
      const competitorResponse = await fetch("data/competitors.json", { cache: "no-cache" });
      if (competitorResponse.ok) competitors = await competitorResponse.json();
    } catch (competitorError) {
      console.error(competitorError);
    }
    try {
      const weeklyResponse = await fetch("data/weekly.json", { cache: "no-cache" });
      if (weeklyResponse.ok) weekly = await weeklyResponse.json();
    } catch (weeklyError) {
      console.error(weeklyError);
    }
    render();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<p class="empty">Could not load progress data.</p><p>Read <a href="progress.md">progress.md</a> or <a href="data/progress.json">data/progress.json</a>.</p>`;
  }
}

main();
