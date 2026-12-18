#!/usr/bin/env node
// Regenerates progress.md from data/progress.json. Edit the JSON, then run this.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = join(root, "data", "progress.json");
const outPath = join(root, "progress.md");

const STATUSES = new Set(["done", "in progress", "on hold", "needs a decision", "planned"]);
const KINDS = new Set(["new", "updated"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const errors = [];
const warnings = [];

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function checkLinks(links, where) {
  if (links == null) return [];
  if (!Array.isArray(links)) {
    errors.push(`${where}.links must be an array`);
    return [];
  }
  return links.map((link, index) => {
    const at = `${where}.links[${index}]`;
    if (!isObject(link) || typeof link.label !== "string" || typeof link.url !== "string") {
      errors.push(`${at} must be { label, url }`);
      return null;
    }
    if (!/^https?:\/\//.test(link.url)) {
      errors.push(`${at}.url must start with http:// or https://`);
    }
    return link;
  }).filter(Boolean);
}

function checkBullets(bullets, where) {
  if (bullets == null) return [];
  if (!Array.isArray(bullets)) {
    errors.push(`${where}.bullets must be an array`);
    return [];
  }
  return bullets.map((bullet, index) => {
    const at = `${where}.bullets[${index}]`;
    if (!isObject(bullet) || typeof bullet.text !== "string" || !bullet.text.trim()) {
      errors.push(`${at} needs text`);
      return null;
    }
    if (bullet.url != null && bullet.url !== "") {
      if (typeof bullet.url !== "string" || !/^https?:\/\//.test(bullet.url)) {
        errors.push(`${at}.url must start with http:// or https://`);
      }
    }
    if (bullet.pill != null && typeof bullet.pill !== "string") errors.push(`${at}.pill must be a string`);
    return bullet;
  }).filter(Boolean);
}

let data;
try {
  data = JSON.parse(readFileSync(dataPath, "utf8"));
} catch (error) {
  console.error(`Could not read ${dataPath}: ${error.message}`);
  process.exit(1);
}

if (!isObject(data.meta)) errors.push("meta must be an object");
if (!data.meta || !ISO_DATE.test(data.meta.last_updated || "")) {
  errors.push("meta.last_updated must be YYYY-MM-DD");
}
if (!data.meta || typeof data.meta.title !== "string" || !data.meta.title.trim()) {
  errors.push("meta.title is required");
}
if (!data.meta || typeof data.meta.subtitle !== "string") {
  errors.push("meta.subtitle is required");
}

for (const key of ["now", "decisions", "workstreams", "log"]) {
  if (!Array.isArray(data[key])) errors.push(`${key} must be an array`);
}

const workstreams = Array.isArray(data.workstreams) ? data.workstreams : [];
const ids = new Set();
for (const [index, item] of workstreams.entries()) {
  const at = `workstreams[${index}]`;
  if (!isObject(item)) {
    errors.push(`${at} must be an object`);
    continue;
  }
  if (typeof item.id !== "string" || !/^[a-z0-9-]+$/.test(item.id)) {
    errors.push(`${at}.id must be a lowercase slug`);
  } else if (ids.has(item.id)) {
    errors.push(`duplicate workstream id ${item.id}`);
  } else {
    ids.add(item.id);
  }
  if (typeof item.name !== "string" || !item.name.trim()) errors.push(`${at}.name is required`);
  if (!STATUSES.has(item.status)) {
    errors.push(`${at}.status must be one of: done, in progress, on hold, needs a decision, planned`);
  }
  if (typeof item.summary !== "string" || !item.summary.trim()) errors.push(`${at}.summary is required`);
  checkLinks(item.links, at);
  checkBullets(item.bullets, at);
}

function checkWorkstreamRef(value, where) {
  if (value == null) return;
  if (typeof value !== "string" || !ids.has(value)) {
    errors.push(`${where} workstream "${value}" does not match a workstream id`);
  }
}

const accomplishments = Array.isArray(data.accomplishments) ? data.accomplishments : [];
for (const [index, item] of accomplishments.entries()) {
  const at = `accomplishments[${index}]`;
  if (!isObject(item) || typeof item.title !== "string") {
    errors.push(`${at} needs a title`);
    continue;
  }
  if (item.href != null && item.href !== "" && (typeof item.href !== "string" || !/^https?:\/\//.test(item.href))) {
    errors.push(`${at}.href must start with http:// or https://`);
  }
  checkWorkstreamRef(item.workstream, at);
  checkBullets(item.bullets, at);
}

const now = Array.isArray(data.now) ? data.now : [];
for (const [index, item] of now.entries()) {
  const at = `now[${index}]`;
  if (!isObject(item) || typeof item.title !== "string" || typeof item.summary !== "string") {
    errors.push(`${at} needs title and summary`);
    continue;
  }
  checkWorkstreamRef(item.workstream, at);
  checkBullets(item.bullets, at);
  const ws = workstreams.find((entry) => entry.id === item.workstream);
  if (ws && (ws.status === "done" || ws.status === "planned")) {
    warnings.push(`${at} "${item.title}" points at ${ws.id}, which is ${ws.status}`);
  }
}

const decisions = Array.isArray(data.decisions) ? data.decisions : [];
const decisionIds = new Set();
for (const [index, item] of decisions.entries()) {
  const at = `decisions[${index}]`;
  if (!isObject(item) || typeof item.title !== "string" || typeof item.summary !== "string") {
    errors.push(`${at} needs title and summary`);
    continue;
  }
  if (item.id != null) {
    if (typeof item.id !== "string" || decisionIds.has(item.id)) errors.push(`${at}.id must be a unique string`);
    else decisionIds.add(item.id);
  }
  if (item.options != null && (!Array.isArray(item.options) || item.options.some((option) => typeof option !== "string"))) {
    errors.push(`${at}.options must be an array of strings`);
  }
  checkWorkstreamRef(item.workstream, at);
  checkBullets(item.bullets, at);
}

if (isObject(data.about)) checkLinks(data.about.links, "about");

const weeks = Array.isArray(data.weeks) ? data.weeks : [];
if (data.weeks != null && !Array.isArray(data.weeks)) errors.push("weeks must be an array");
for (const [index, week] of weeks.entries()) {
  const at = `weeks[${index}]`;
  if (!isObject(week) || typeof week.label !== "string" || !week.label.trim()) {
    errors.push(`${at} needs a label`);
    continue;
  }
  if (!ISO_DATE.test(week.start || "")) errors.push(`${at}.start must be YYYY-MM-DD`);
  if (!Array.isArray(week.items)) {
    errors.push(`${at}.items must be an array`);
    continue;
  }
  for (const [itemIndex, item] of week.items.entries()) {
    const where = `${at}.items[${itemIndex}]`;
    if (!isObject(item) || typeof item.title !== "string" || !item.title.trim()) {
      errors.push(`${where} needs a title`);
      continue;
    }
    if (!KINDS.has(item.kind)) errors.push(`${where}.kind must be new or updated`);
    if (!STATUSES.has(item.status)) errors.push(`${where}.status must be a workstream status`);
    checkLinks(item.links, where);
  }
}

const log = Array.isArray(data.log) ? data.log : [];
let previousDate = null;
for (const [index, item] of log.entries()) {
  const at = `log[${index}]`;
  if (!isObject(item) || typeof item.title !== "string" || typeof item.summary !== "string") {
    errors.push(`${at} needs title and summary`);
    continue;
  }
  if (item.date != null && !ISO_DATE.test(item.date)) {
    errors.push(`${at}.date must be YYYY-MM-DD or null`);
  }
  if (item.date && previousDate && item.date > previousDate) {
    errors.push(`${at}.date ${item.date} is newer than an earlier entry (${previousDate}). Keep the log newest first.`);
  }
  if (item.date) previousDate = item.date;
  checkWorkstreamRef(item.workstream, at);
  checkLinks(item.links, at);
  checkBullets(item.bullets, at);
}

if (errors.length) {
  for (const error of errors) console.error(`error: ${error}`);
  process.exit(1);
}
for (const warning of warnings) console.warn(`warning: ${warning}`);

function mdText(value) {
  return String(value ?? "").trim();
}

function bulletLines(bullets) {
  if (!bullets || !bullets.length) return [];
  return bullets.map((bullet) => {
    const prefix = bullet.pill ? `${bullet.pill}: ` : "";
    return bullet.url ? `- ${prefix}[${bullet.text}](${bullet.url})` : `- ${prefix}${bullet.text}`;
  });
}

function linkLines(links) {
  if (!links || !links.length) return [];
  return links.map((link) => `- [${link.label}](${link.url})`);
}

function workstreamLine(id) {
  if (!id) return "Workstream: none";
  const match = workstreams.find((item) => item.id === id);
  const name = match ? match.name : id;
  return `Workstream: ${name} (\`${id}\`)`;
}

function tagLabel(tag) {
  if (tag === "updated") return "Updated";
  if (tag === "new") return "New";
  return "";
}

function viewItemLines(item) {
  const tag = tagLabel(item.tag);
  const owner = item.owner ? `**${item.owner}:** ` : "";
  const prefix = `${owner}${tag ? `${tag}: ` : ""}`;
  if (item.tail && item.tail.url && item.tail.label) {
    return [`- ${prefix}${mdText(item.text)} [${item.tail.label}](${item.tail.url})`];
  }
  const links = linkLines(item.links);
  if (links.length === 1 && item.text === item.links[0].label) {
    return [`- ${prefix}[${item.links[0].label}](${item.links[0].url})`];
  }
  if (links.length === 1 && item.text && item.text.includes(item.links[0].label)) {
    const [before, after] = item.text.split(item.links[0].label);
    return [`- ${prefix}${before}[${item.links[0].label}](${item.links[0].url})${after || ""}`];
  }
  const lines = [`- ${prefix}${mdText(item.text)}`];
  for (const link of links) lines.push(`  ${link}`);
  return lines;
}

function channelLines(channels) {
  const lines = [];
  for (const group of channels || []) {
    lines.push(`### ${group.channel}`, "");
    if (group.note) lines.push(group.note, "");
    for (const item of group.items || []) lines.push(...viewItemLines(item));
    lines.push("");
  }
  return lines;
}

const views = isObject(data.views) ? data.views : null;
const lines = [];
lines.push("<!-- Generated from data/progress.json by scripts/build-md.mjs. Do not edit by hand. -->", "");
lines.push(`# ${data.meta.title}`, "");
lines.push(data.meta.subtitle, "");
lines.push(`Last updated: ${data.meta.last_updated}`, "");

function weekChannel(label, name) {
  const week = (views.all_done || []).find((item) => item.label === label);
  return week && (week.channels || []).find((group) => group.channel === name);
}

function ownerGroups(items) {
  const order = ["Shayaan", "Shannon"];
  return order.map((owner) => ({ owner, items: items.filter((item) => item.owner === owner) })).filter((group) => group.items.length);
}

if (!views) {
  lines.push("Views are missing from data/progress.json.", "");
} else {
  const weekLabel = (views.all_done || [])[0] && views.all_done[0].label;
  const doneHeading = weekLabel && /^Week of /i.test(weekLabel)
    ? `Done this week (${weekLabel.replace(/^Week of /, "week of ")})`
    : "Done this week (week of Dec 14, 2026)";
  lines.push(`## ${doneHeading}`, "");
  const fresh = ((weekChannel("Week of Dec 14, 2026", "Articles") || {}).items || []).filter((item) => item.tag === "new");
  const summary = (weekChannel("Week of Dec 14, 2026", "Done this week") || {}).items || [];
  for (const item of [...fresh, ...summary]) lines.push(...viewItemLines(item));
  lines.push("");

  lines.push("## Up next week", "");
  for (const item of views.next_week || []) lines.push(`- ${item}`);
  lines.push("");

  const tasks = (views.done_this_week || []).find((group) => group.channel === "Human tasks");
  lines.push("## Human tasks", "");
  if (tasks && tasks.note) lines.push(tasks.note, "");
  lines.push("Add items here when they open. Remove an item only once it is resolved.", "");
  for (const group of ownerGroups((tasks && tasks.items) || [])) {
    lines.push(`### ${group.owner}`, "");
    for (const item of group.items) lines.push(...viewItemLines(item));
    lines.push("");
  }

  lines.push("## Log", "");
  lines.push("Activity log and everything recorded so far, newest first.", "");
}

lines.push("Newest first. Entries with no date are listed after dated entries. Do not invent a date for them.", "");
if (!log.length) lines.push("No activity yet.", "");
for (const item of log) {
  const heading = item.date ? `### ${item.date}: ${item.title}` : `### ${item.title}`;
  lines.push(heading, "");
  if (!item.date) lines.push("Date: none", "");
  lines.push(workstreamLine(item.workstream), "");
  lines.push(mdText(item.summary));
  const linked = linkLines(item.links);
  if (linked.length) lines.push("", ...linked);
  lines.push("");
}

if (views) {
  for (const week of views.all_done || []) {
    lines.push(`### ${week.label}`, "");
    for (const group of week.channels || []) {
      if (group.channel === "Human tasks" || group.channel === "Next week") continue;
      lines.push(`#### ${group.channel}`, "");
      if (group.note) lines.push(group.note, "");
      for (const item of group.items || []) lines.push(...viewItemLines(item));
      lines.push("");
    }
  }

  lines.push("## GTM", "");
  if ((views.gtm_read || []).length) {
    lines.push("### What's happening", "");
    for (const line of views.gtm_read) lines.push(`- ${line}`);
    lines.push("");
  }
  lines.push("### Performance", "");
  for (const item of views.overview || []) {
    lines.push(`- **${item.label}:** ${item.value}`);
    if (item.detail) lines.push(`  ${item.detail}`);
    lines.push(`  As of ${item.as_of}. Source: ${item.source}`);
  }
  if ((views.not_tracked || []).length) {
    lines.push("", "#### Not tracked yet", "");
    for (const line of views.not_tracked) lines.push(`- ${line}`);
  }
  lines.push("", "### Creators", "");
  lines.push("14 unsent ScrollFix drafts are in Shannon's Gmail Drafts (10 creator outreach emails and 4 editorial and directory pitches: 9to5Mac, 148Apps, Indie Dev Monday, No Distractions). Waiting on Shannon. No email addresses are listed.", "");
  const creators = weekChannel("Week of Dec 7 to 13", "Creators");
  if (creators) for (const item of creators.items || []) lines.push(...viewItemLines(item));
  lines.push("", "### Quora", "");
  lines.push("7 live answers, including 2 posted Dec 18. New answers continue every 3 days.", "");
  const quora = weekChannel("Week of Dec 7 to 13", "Quora");
  if (quora) for (const item of quora.items || []) lines.push(...viewItemLines(item));
  lines.push("", "### Reddit", "");
  lines.push("Blocked. Waiting on Shannon to turn on routing the browser through her computer. Reddit blocks the posting browser.", "");
  const reddit = weekChannel("Week of Dec 7 to 13", "Reddit");
  if (reddit) for (const item of reddit.items || []) lines.push(...viewItemLines(item));
  lines.push("", "### SEO/AEO", "", "#### Search and AI visibility", "");
  for (const line of views.visibility || []) lines.push(`- ${line}`);
  lines.push("", "#### This week", "");
  const articles = weekChannel("Week of Dec 14, 2026", "Articles");
  if (articles) for (const item of articles.items || []) lines.push(...viewItemLines(item));
  const backend = weekChannel("Week of Dec 14, 2026", "Backend");
  if (backend) for (const item of backend.items || []) lines.push(...viewItemLines(item));
  lines.push("", "#### Guides already published", "");
  const earlier = weekChannel("Week of Dec 7 to 13", "Articles");
  if (earlier) for (const item of earlier.items || []) lines.push(...viewItemLines(item));
  lines.push("");

  lines.push("## Market analysis", "", views.market_sentiment || "", "");
  lines.push("## Competitor analysis", "");
  try {
    const competitors = JSON.parse(readFileSync(join(root, "data", "competitors.json"), "utf8"));
    const weeks = [...(competitors.weeks || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    for (const week of weeks) {
      lines.push(`### ${week.title || week.date}`, "", week.body || "", "");
    }
  } catch (error) {
    lines.push("Competitor sweeps could not be read.", "");
  }
}

if (isObject(data.about)) {
  lines.push("## About", "");
  if (data.about.summary) lines.push(mdText(data.about.summary), "");
  if (data.about.pricing) lines.push(`Pricing: ${mdText(data.about.pricing)}`, "");
  if (data.about.cofounders) lines.push(`Cofounders: ${mdText(data.about.cofounders)}`, "");
  const aboutLinks = checkLinks(data.about.links, "about");
  if (aboutLinks.length) {
    for (const link of aboutLinks) lines.push(`- [${link.label}](${link.url})`);
    lines.push("");
  }
}

writeFileSync(outPath, `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`);
console.log(`Wrote ${outPath}`);
