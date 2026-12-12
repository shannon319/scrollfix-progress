"use strict";

const STATUSES = ["done", "in progress", "waiting", "planned"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const state = { status: "all", workstream: "all" };
let progress = null;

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

function summaryHtml(text) {
  return String(text ?? "")
    .trim()
    .split(/\n{2,}/)
    .filter(Boolean)
    .map((paragraph) => `<p>${esc(paragraph)}</p>`)
    .join("");
}

function linksHtml(links) {
  if (!links || !links.length) return "";
  const items = links.map((link) => {
    const href = safeUrl(link.url);
    const label = esc(link.label || link.url || "Link");
    if (!href) return `<li>${label}</li>`;
    const external = new URL(href).origin !== location.origin;
    const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : "";
    return `<li><a href="${esc(href)}"${attrs}>${label}</a></li>`;
  });
  return `<ul class="links">${items.join("")}</ul>`;
}

function workstreamById(id) {
  if (!id || !progress) return null;
  return (progress.workstreams || []).find((item) => item.id === id) || null;
}

function statusFor(workstreamId) {
  return workstreamById(workstreamId)?.status || "";
}

function pill(status) {
  if (!status) return "";
  const slug = status.replace(/\s+/g, "-");
  return `<span class="pill pill-${slug}">${esc(status)}</span>`;
}

function attr(name, value) {
  return ` ${name}="${esc(value || "")}"`;
}

function filterAttrs(workstreamId) {
  return ` data-filter-item${attr("data-workstream", workstreamId || "")}${attr("data-status", statusFor(workstreamId))}`;
}

function readInitialState() {
  const params = new URLSearchParams(location.search);
  const status = params.get("status");
  const workstream = params.get("workstream");
  if (status && (status === "all" || STATUSES.includes(status))) state.status = status;
  if (workstream) state.workstream = workstream;
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.status !== "all") params.set("status", state.status);
  if (state.workstream !== "all") params.set("workstream", state.workstream);
  const query = params.toString();
  history.replaceState(null, "", query ? `${location.pathname}?${query}` : location.pathname);
}

function render() {
  const meta = progress.meta || {};
  const title = meta.title || "ScrollFix: progress";
  document.title = title;
  const updated = meta.last_updated || "";
  const friendly = formatDate(updated) || updated;

  const about = progress.about || {};
  const aboutLinks = linksHtml(about.links || []);
  const workstreams = progress.workstreams || [];
  const counts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  for (const item of workstreams) {
    if (counts[item.status] != null) counts[item.status] += 1;
  }
  const countLine = STATUSES.map((status) => `${counts[status]} ${status}`).join(" · ");

  const options = ['<option value="all">All workstreams</option>']
    .concat(workstreams.map((item) => {
      const selected = item.id === state.workstream ? " selected" : "";
      return `<option value="${esc(item.id)}"${selected}>${esc(item.name)}</option>`;
    }))
    .join("");

  const statusButtons = ['<button type="button" data-status-filter="all">All</button>']
    .concat(STATUSES.map((status) => `<button type="button" data-status-filter="${esc(status)}">${esc(status)}</button>`))
    .join("");

  const nowItems = (progress.now || []).map((item) => `
    <article class="card now-item"${filterAttrs(item.workstream)}>
      <h3>${esc(item.title)}</h3>
      <div class="summary">${summaryHtml(item.summary)}</div>
    </article>`).join("");

  const decisionItems = (progress.decisions || []).map((item) => {
    const optionsList = (item.options || []).length
      ? `<p class="label">Options</p><ol class="options">${item.options.map((option) => `<li>${esc(option)}</li>`).join("")}</ol>`
      : "";
    return `
      <article class="card decision" id="${esc(item.id || "")}"${filterAttrs(item.workstream)}>
        <h3>${esc(item.title)}</h3>
        <div class="summary">${summaryHtml(item.summary)}</div>
        ${optionsList}
      </article>`;
  }).join("");

  const workstreamItems = workstreams.map((item) => `
    <article class="card" id="workstream-${esc(item.id)}" data-filter-item data-workstream="${esc(item.id)}" data-status="${esc(item.status)}">
      <div class="card-head">
        <h3>${esc(item.name)}</h3>
        ${pill(item.status)}
      </div>
      <div class="summary">${summaryHtml(item.summary)}</div>
      ${linksHtml(item.links || [])}
    </article>`).join("");

  const logItems = (progress.log || []).map((item) => {
    const dateLabel = item.date ? formatDate(item.date) : "";
    const time = item.date && dateLabel
      ? `<time datetime="${esc(item.date)}">${esc(dateLabel)}</time>`
      : "";
    const name = workstreamById(item.workstream)?.name;
    const tag = item.workstream
      ? `<button type="button" class="tag" data-set-workstream="${esc(item.workstream)}">${esc(name || item.workstream)}</button>`
      : "";
    const meta = (time || tag) ? `<p class="meta-line">${time}${tag}</p>` : "";
    return `
      <article class="card"${filterAttrs(item.workstream)}${attr("data-date", item.date || "")}>
        ${meta}
        <h3>${esc(item.title)}</h3>
        <div class="summary">${summaryHtml(item.summary)}</div>
        ${linksHtml(item.links || [])}
      </article>`;
  }).join("");

  document.getElementById("app").innerHTML = `
    <header>
      <h1>${esc(title)}</h1>
      <p class="subtitle">${esc(meta.subtitle || "")}</p>
      <p class="updated">Last updated <time datetime="${esc(updated)}">${esc(friendly)}</time></p>
      <nav class="toc" aria-label="On this page">
        <a href="#now">Now</a>
        <a href="#decisions">Needs a decision</a>
        <a href="#workstreams">Workstreams</a>
        <a href="#log">Activity log</a>
      </nav>
    </header>
    <aside class="about" id="about">
      <h2>About</h2>
      <div class="summary">${summaryHtml(about.summary || "")}</div>
      ${about.pricing ? `<p><span class="label">Pricing</span>${esc(about.pricing)}</p>` : ""}
      ${about.cofounders ? `<p><span class="label">Cofounders</span>${esc(about.cofounders)}</p>` : ""}
      ${aboutLinks}
    </aside>
    <div class="filters">
      <div>
        <span class="filter-label" id="status-filter-label">Status</span>
        <div class="status-filters" role="group" aria-labelledby="status-filter-label">${statusButtons}</div>
      </div>
      <label class="workstream-field">
        <span>Workstream</span>
        <select id="workstream-filter">${options}</select>
      </label>
    </div>
    <section class="section" id="now" data-section-items>
      <h2>Now</h2>
      <p class="empty" data-empty hidden>Nothing in this filter.</p>
      ${nowItems || '<p data-inherent-empty>Nothing in flight.</p>'}
    </section>
    <section class="section" id="decisions" data-section-items>
      <h2>Needs a decision</h2>
      <p class="empty" data-empty hidden>Nothing in this filter.</p>
      ${decisionItems || '<p data-inherent-empty>Nothing waiting on a decision.</p>'}
    </section>
    <section class="section" id="workstreams" data-section-items>
      <h2>Workstreams</h2>
      <p class="counts">${esc(countLine)}</p>
      <p class="empty" data-empty hidden>Nothing in this filter.</p>
      ${workstreamItems}
    </section>
    <section class="section" id="log" data-section-items>
      <h2>Activity log</h2>
      <p class="empty" data-empty hidden>Nothing in this filter.</p>
      ${logItems || '<p data-inherent-empty>No activity yet.</p>'}
    </section>
  `;
}

function applyFilter() {
  const filtering = state.status !== "all" || state.workstream !== "all";
  document.querySelectorAll("[data-status-filter]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.getAttribute("data-status-filter") === state.status));
  });
  const select = document.getElementById("workstream-filter");
  if (select && select.value !== state.workstream) {
    const known = [...select.options].some((option) => option.value === state.workstream);
    select.value = known ? state.workstream : "all";
    if (!known) state.workstream = "all";
  }

  document.querySelectorAll("[data-filter-item]").forEach((item) => {
    const workstream = item.getAttribute("data-workstream") || "";
    const status = item.getAttribute("data-status") || "";
    const workstreamOk = state.workstream === "all" || workstream === state.workstream;
    const statusOk = state.status === "all" || status === state.status;
    item.hidden = !(workstreamOk && statusOk);
  });

  document.querySelectorAll("[data-section-items]").forEach((section) => {
    const items = [...section.querySelectorAll("[data-filter-item]")];
    const anyVisible = items.some((item) => !item.hidden);
    const empty = section.querySelector("[data-empty]");
    const inherent = section.querySelector("[data-inherent-empty]");
    if (empty) empty.hidden = !(filtering && items.length > 0 && !anyVisible);
    if (inherent) inherent.hidden = filtering;
  });
}

function bind() {
  const app = document.getElementById("app");
  app.addEventListener("click", (event) => {
    const statusButton = event.target.closest("[data-status-filter]");
    if (statusButton) {
      state.status = statusButton.getAttribute("data-status-filter");
      syncUrl();
      applyFilter();
      return;
    }
    const workstreamButton = event.target.closest("[data-set-workstream]");
    if (workstreamButton) {
      state.workstream = workstreamButton.getAttribute("data-set-workstream");
      state.status = "all";
      syncUrl();
      applyFilter();
    }
  });
  app.addEventListener("change", (event) => {
    if (event.target.id !== "workstream-filter") return;
    state.workstream = event.target.value;
    syncUrl();
    applyFilter();
  });
}

async function main() {
  bind();
  readInitialState();
  const app = document.getElementById("app");
  try {
    const response = await fetch("data/progress.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    progress = await response.json();
    if (state.workstream !== "all" && !workstreamById(state.workstream)) state.workstream = "all";
    render();
    applyFilter();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<p class="empty">Could not load progress data.</p><p>Read <a href="progress.md">progress.md</a> or <a href="data/progress.json">data/progress.json</a>.</p>`;
  }
}

main();
