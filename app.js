"use strict";

const MAIN_TABS = [
  { id: "progress", label: "ScrollFix progress" },
  { id: "gtm", label: "GTM" },
  { id: "market-analysis", label: "Market analysis" },
  { id: "competitors", label: "Competitor analysis" }
];

const PROGRESS_TABS = [
  { id: "progress/done", label: "Done this week" },
  { id: "progress/next", label: "Up next week" },
  { id: "progress/human-tasks", label: "Human tasks" },
  { id: "progress/log", label: "Log" }
];

const GTM_TABS = [
  { id: "gtm/creators", label: "Creators" },
  { id: "gtm/quora", label: "Quora" },
  { id: "gtm/reddit", label: "Reddit" },
  { id: "gtm/seo-aeo", label: "SEO/AEO" }
];

const MAIN_IDS = new Set(MAIN_TABS.map((tab) => tab.id));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let progress = null;
let competitors = { weeks: [] };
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

function ownerHtml(owner) {
  if (!owner) return "";
  return `<strong>${esc(owner)}:</strong> `;
}

function itemHtml(item) {
  const links = item.links || [];
  const tag = tagHtml(item.tag);
  const owner = ownerHtml(item.owner);
  if (item.tail && item.tail.url) {
    return `<li>${owner}${tag}${esc(item.text || "")} ${linkHtml(item.tail.url, item.tail.label)}</li>`;
  }
  if (links.length === 1 && item.text === links[0].label) {
    return `<li>${owner}${tag}${linkHtml(links[0].url, links[0].label)}</li>`;
  }
  if (links.length === 1 && item.text && item.text.includes(links[0].label)) {
    const [before, after] = item.text.split(links[0].label);
    return `<li>${owner}${tag}${esc(before)}${linkHtml(links[0].url, links[0].label)}${esc(after || "")}</li>`;
  }
  const nested = links.length
    ? `<ul class="bullets">${links.map((link) => `<li>${linkHtml(link.url, link.label)}</li>`).join("")}</ul>`
    : "";
  return `<li>${owner}${tag}${esc(item.text || "")}${nested}</li>`;
}

function channelAnchor(name) {
  return "channel-" + String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function channelsHtml(channels) {
  return (channels || []).map((group) => {
    const image = group.image
      ? `<figure class="ux-shot"><img src="${esc(group.image)}" alt="${esc(group.imageAlt || group.channel)}"></figure>`
      : "";
    const note = group.note ? `<p class="note">${esc(group.note)}</p>` : "";
    return `
    <section class="channel" id="${esc(channelAnchor(group.channel))}">
      <h3>${esc(group.channel)}</h3>
      ${note}
      <ul class="plain">${(group.items || []).map(itemHtml).join("")}</ul>
      ${image}
    </section>`;
  }).join("");
}

function views() {
  return (progress && progress.views) || {};
}

function weekByLabel(label) {
  return (views().all_done || []).find((week) => week.label === label) || null;
}

function channelIn(label, name) {
  const week = weekByLabel(label);
  return (week && week.channels || []).find((group) => group.channel === name) || null;
}

function weekHeading() {
  const label = (views().all_done || [])[0] && views().all_done[0].label;
  if (label && /^Week of /i.test(label)) return `Done this week (${label.replace(/^Week of /, "week of ")})`;
  return "Done this week (week of Dec 14, 2026)";
}

function newestWeekLabel() {
  return ((views().all_done || [])[0] && views().all_done[0].label) || "Week of Dec 14, 2026";
}

function renderDoneThisWeek() {
  const label = newestWeekLabel();
  const articles = channelIn(label, "Articles");
  const summary = channelIn(label, "Done this week");
  const fresh = (articles && articles.items) || [];
  const rest = (summary && summary.items) || [];
  const items = [...fresh, ...rest];
  if (!items.length) return '<p class="empty">Nothing finished this week.</p>';
  return `<ul class="plain">${items.map(itemHtml).join("")}</ul>`;
}

function renderNextWeek() {
  const items = views().next_week || [];
  if (!items.length) return '<p class="empty">Nothing listed for next week.</p>';
  return `<ul class="plain next-list">${items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
}

function renderWeekArchive(week) {
  const channels = (week.channels || []).filter((group) => group.channel !== "Human tasks" && group.channel !== "Next week");
  return channelsHtml(channels);
}

function workstreamById(id) {
  if (!id || !progress) return null;
  return (progress.workstreams || []).find((item) => item.id === id) || null;
}

function renderLog() {
  const entries = progress.log || [];
  const cards = entries.length
    ? `<div class="stack">${entries.map((entry) => {
      const dateLabel = entry.date ? formatDate(entry.date) : "";
      const time = entry.date && dateLabel
        ? `<time datetime="${esc(entry.date)}">${esc(dateLabel)}</time>`
        : "";
      const name = workstreamById(entry.workstream)?.name || "";
      const meta = (time || name) ? `<p class="meta-line">${time}${name ? ` ${esc(name)}` : ""}</p>` : "";
      const links = (entry.links || []).map((link) => `<li>${linkHtml(link.url, link.label)}</li>`).join("");
      const list = links ? `<ul class="log-links">${links}</ul>` : "";
      return `<article class="card log-entry">${meta}<h3>${esc(entry.title)}</h3><p class="summary">${esc(entry.summary || "")}</p>${list}</article>`;
    }).join("")}</div>`
    : "";
  const weeks = (views().all_done || []).map((week, index) => `
    <details class="sweep" ${index === 0 ? "open" : ""}>
      <summary>${esc(week.label)}</summary>
      ${renderWeekArchive(week)}
    </details>`).join("");
  if (!cards && !weeks) return '<p class="empty">No activity yet.</p>';
  return `<p class="note">Activity log and everything recorded so far, newest first. Open tasks stay on the Human tasks tab.</p>${cards}${weeks}`;
}

function routeFromHash() {
  const aliases = {
    "human-tasks": "progress/human-tasks",
    "done-this-week": "progress/done",
    "next-week": "progress/next",
    "all-done": "progress/log",
    "log": "progress/log",
    "gtm-overview": "gtm/creators",
    "gtm-creators": "gtm/creators",
    "gtm-quora": "gtm/quora",
    "gtm-reddit": "gtm/reddit",
    "gtm-seo": "gtm/seo-aeo",
    market: "market-analysis"
  };
  let raw = (location.hash || "").replace(/^#/, "");
  if (aliases[raw]) raw = aliases[raw];
  if (!raw || raw === "progress" || raw === "progress/done") return { tab: "progress", sub: "progress/done", canonical: raw === "progress/done" ? "#progress/done" : "#progress" };
  if (raw === "progress/next" || raw === "progress/human-tasks" || raw === "progress/log") {
    return { tab: "progress", sub: raw, canonical: `#${raw}` };
  }
  if (raw === "gtm") return { tab: "gtm", sub: "gtm/creators", canonical: "#gtm" };
  if (raw === "gtm/creators" || raw === "gtm/quora" || raw === "gtm/reddit" || raw === "gtm/seo-aeo") {
    return { tab: "gtm", sub: raw, canonical: `#${raw}` };
  }
  if (raw === "market-analysis") return { tab: "market-analysis", sub: null, canonical: "#market-analysis" };
  if (raw === "competitors" || raw.startsWith("competitors/")) return { tab: "competitors", sub: null, canonical: "#competitors" };
  return { tab: "progress", sub: "progress/done", canonical: "#progress" };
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

function humanGroups() {
  const channel = (views().done_this_week || []).find((group) => group.channel === "Human tasks");
  const items = (channel && channel.items) || [];
  const order = ["Shayaan", "Shannon"];
  return order.map((owner) => ({
    owner,
    items: items.filter((item) => item.owner === owner)
  })).filter((group) => group.items.length);
}

function renderHumanTasks() {
  const groups = humanGroups();
  if (!groups.length) return '<p class="empty">Nothing open.</p>';
  const note = "Things a person on the team needs to do or decide.";
  return `<p class="note">${esc(note)}</p>` + groups.map((group) => `
    <section class="channel">
      <h3>${esc(group.owner)}</h3>
      <ul class="plain">${group.items.map(itemHtml).join("")}</ul>
    </section>`).join("");
}

function renderOverview() {
  const metrics = views().overview || [];
  const missing = views().not_tracked || [];
  const read = views().gtm_read || [];
  const metricHtml = metrics.map((item) => `
    <article class="metric">
      <h3>${esc(item.label)}</h3>
      <p>${esc(item.value)}</p>
      ${item.detail ? `<p>${esc(item.detail)}</p>` : ""}
      <p class="source">As of ${esc(item.as_of)}. Source: ${esc(item.source)}</p>
    </article>`).join("");
  const gaps = missing.length
    ? `<section class="channel"><h3>Not tracked yet</h3><ul class="plain">${missing.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`
    : "";
  const readHtml = read.length
    ? `<section class="channel"><h3>What's happening</h3><ul class="plain">${read.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`
    : "";
  return metricHtml + gaps + readHtml;
}

function inFlight(pattern) {
  return (views().next_week || []).filter((line) => pattern.test(line));
}

function flightHtml(lines) {
  if (!lines.length) return "";
  return `<section class="channel"><h3>In flight</h3><ul class="plain">${lines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`;
}

function renderCreators() {
  const group = channelIn("Week of Dec 7 to 13", "Creators");
  return `<p class="note">14 unsent ScrollFix drafts are in Shannon's Gmail Drafts (10 creator outreach emails and 4 editorial and directory pitches: 9to5Mac, 148Apps, Indie Dev Monday, No Distractions). Waiting on Shannon. No email addresses are listed here.</p>`
    + (group ? channelsHtml([group]) : "")
    + flightHtml(inFlight(/creator|pitch email/i));
}

function renderQuora() {
  const group = channelIn("Week of Dec 7 to 13", "Quora");
  return `<p class="note">7 live answers, including 2 posted Dec 18. New answers continue every 3 days.</p>`
    + (group ? channelsHtml([group]) : "")
    + flightHtml(inFlight(/quora/i));
}

function renderReddit() {
  const group = channelIn("Week of Dec 7 to 13", "Reddit");
  return `<p class="note">Blocked. Waiting on Shannon to turn on routing the browser through her computer. Reddit blocks the posting browser.</p>`
    + (group ? channelsHtml([group]) : "");
}

function renderSeo() {
  const current = channelIn(newestWeekLabel(), "Articles");
  const earlier = channelIn("Week of Dec 7 to 13", "Articles");
  const engine = channelIn("Week of Dec 7 to 13", "Content engine");
  const backend = channelIn(newestWeekLabel(), "Backend");
  const lines = views().visibility || [];
  const check = lines.length
    ? `<section class="channel"><h3>Search and AI visibility</h3><ul class="plain">${lines.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></section>`
    : "";
  return check
    + (current ? `<h3 class="week-label">This week</h3>${channelsHtml([current])}` : "")
    + (backend ? channelsHtml([backend]) : "")
    + (engine ? channelsHtml([engine]) : "")
    + (earlier ? `<h3 class="week-label">Guides already published</h3>${channelsHtml([earlier])}` : "")
    + flightHtml(inFlight(/guide|index|Search Console|visibility|article/i));
}

function renderMarket() {
  const body = views().market_sentiment || "";
  return `<h2 class="panel-title">Market sentiment</h2><div class="sentiment">${renderSweepBody(body)}</div>`;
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

function tabButtons(tabs, label, listName) {
  const sub = listName === "main" ? "" : " subtabs";
  return `<div class="tabs${sub}" role="tablist" aria-label="${esc(label)}" data-tablist="${esc(listName)}">${tabs.map((tab) => `<button type="button" role="tab" id="tab-${tab.id.replace(/[/#]/g, "-")}" data-tab="${esc(tab.id)}" aria-selected="false">${esc(tab.label)}</button>`).join("")}</div>`;
}

function subPanel(parent, id, body) {
  return `<div class="subpanel" data-parent="${esc(parent)}" data-subpanel="${esc(id)}" role="tabpanel" tabindex="-1" hidden>${body}</div>`;
}

function render() {
  const meta = progress.meta || {};
  const title = meta.title || "ScrollFix progress";
  document.title = title;
  if (!location.hash) history.replaceState(null, "", "#progress");
  const updated = meta.last_updated || "";
  const friendly = formatDate(updated) || updated;

  document.getElementById("app").innerHTML = `
    <header>
      <div class="header-row">
        <h1>${esc(title)}</h1>
        <p class="updated">Last updated <time datetime="${esc(updated)}">${esc(friendly)}</time></p>
      </div>
    </header>
    ${tabButtons(MAIN_TABS, "Sections", "main")}
    <section class="panel" id="panel-progress" data-panel="progress" role="tabpanel" tabindex="-1">
      ${tabButtons(PROGRESS_TABS, "ScrollFix progress", "progress")}
      ${subPanel("progress", "progress/done", `<h2 class="panel-title">${esc(weekHeading())}</h2>${renderDoneThisWeek()}`)}
      ${subPanel("progress", "progress/next", `<h2 class="panel-title">Up next week</h2>${renderNextWeek()}`)}
      ${subPanel("progress", "progress/human-tasks", `<h2 class="panel-title">Human tasks</h2>${renderHumanTasks()}`)}
      ${subPanel("progress", "progress/log", `<h2 class="panel-title">Log</h2>${renderLog()}`)}
    </section>
    <section class="panel" id="panel-gtm" data-panel="gtm" role="tabpanel" tabindex="-1" hidden>
      <h2 class="panel-title">GTM</h2>
      ${renderOverview()}
      ${tabButtons(GTM_TABS, "GTM", "gtm")}
      ${subPanel("gtm", "gtm/creators", renderCreators())}
      ${subPanel("gtm", "gtm/quora", renderQuora())}
      ${subPanel("gtm", "gtm/reddit", renderReddit())}
      ${subPanel("gtm", "gtm/seo-aeo", renderSeo())}
    </section>
    <section class="panel" id="panel-market-analysis" data-panel="market-analysis" role="tabpanel" tabindex="-1" hidden>
      ${renderMarket()}
    </section>
    <section class="panel" id="panel-competitors" data-panel="competitors" role="tabpanel" tabindex="-1" hidden>
      <h2 class="panel-title">Competitor analysis</h2>
      ${renderCompetitors()}
    </section>
  `;
  applyRoute(routeFromHash(), false);
}

function applyRoute(route, focusPanel) {
  const tab = MAIN_IDS.has(route.tab) ? route.tab : "progress";
  const sub = route.sub;
  document.querySelectorAll("[data-tablist='main'] [data-tab]").forEach((button) => {
    const selected = button.getAttribute("data-tab") === tab;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll("[data-tablist='progress'] [data-tab]").forEach((button) => {
    const selected = tab === "progress" && button.getAttribute("data-tab") === sub;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll("[data-tablist='gtm'] [data-tab]").forEach((button) => {
    const selected = tab === "gtm" && button.getAttribute("data-tab") === sub;
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  });
  document.querySelectorAll("[data-panel]").forEach((panel) => {
    panel.hidden = panel.getAttribute("data-panel") !== tab;
  });
  document.querySelectorAll("[data-subpanel]").forEach((panel) => {
    const parent = panel.getAttribute("data-parent");
    panel.hidden = parent !== tab || panel.getAttribute("data-subpanel") !== sub;
  });
  if (route.canonical && location.hash !== route.canonical) {
    history.replaceState(null, "", route.canonical);
  }
  if (focusPanel) {
    const panel = document.querySelector(`[data-subpanel="${sub}"]`) || document.getElementById(`panel-${tab}`);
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
    const current = event.target.closest("[data-tab]");
    if (!current) return;
    const list = current.closest("[role='tablist']");
    const buttons = [...list.querySelectorAll("[data-tab]")];
    const index = buttons.indexOf(current);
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
    render();
  } catch (error) {
    console.error(error);
    app.innerHTML = `<p class="empty">Could not load progress data.</p><p>Read <a href="progress.md">progress.md</a> or <a href="data/progress.json">data/progress.json</a>.</p>`;
  }
}

main();
