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

const lines = [];
lines.push("<!-- Generated from data/progress.json by scripts/build-md.mjs. Do not edit by hand. -->", "");
lines.push(`# ${data.meta.title}`, "");
lines.push(data.meta.subtitle, "");
lines.push(`Last updated: ${data.meta.last_updated}`, "");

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

lines.push("## This week", "");
if (!weeks.length) lines.push("No weeks yet.", "");
for (const week of weeks) {
  lines.push(`### ${week.label}`, "");
  lines.push(`Start: ${week.start}`, "");
  for (const item of week.items) {
    const kind = item.kind === "updated" ? "Updated" : "New";
    lines.push(`#### ${kind}: ${item.title}`, "");
    lines.push(`Status: ${item.status}`, "");
    lines.push(...linkLines(item.links), "");
  }
}

lines.push("## Accomplished", "");
if (!accomplishments.length) lines.push("Nothing accomplished yet.", "");
for (const item of accomplishments) {
  lines.push(`### ${item.title}`, "");
  if (item.note) lines.push(mdText(item.note), "");
  if (item.href) lines.push(`[${item.title}](${item.href})`, "");
  lines.push(...bulletLines(item.bullets), "");
}

lines.push("## In progress", "");
const inProgressOrder = ["quora", "content-plan", "aso"];
const inProgress = workstreams
  .filter((item) => item.status === "in progress")
  .sort((a, b) => (inProgressOrder.indexOf(a.id) < 0 ? 99 : inProgressOrder.indexOf(a.id)) - (inProgressOrder.indexOf(b.id) < 0 ? 99 : inProgressOrder.indexOf(b.id)));
if (!inProgress.length) lines.push("Nothing in progress.", "");
for (const item of inProgress) {
  lines.push(`### ${item.name}`, "");
  lines.push(`Status: ${item.status}`, "");
  lines.push(mdText(item.summary), "");
  lines.push(...bulletLines(item.bullets), "");
}

lines.push("## Needs a decision", "");
if (!decisions.length) lines.push("Nothing needs a decision.", "");
for (const item of decisions) {
  lines.push(`### ${item.title}`, "");
  if (item.id) lines.push(`Id: \`${item.id}\``, "");
  lines.push(workstreamLine(item.workstream), "");
  lines.push(mdText(item.summary), "");
  lines.push(...bulletLines(item.bullets));
  const options = Array.isArray(item.options) ? item.options : [];
  if (options.length) {
    lines.push("", "Options:", "");
    options.forEach((option, index) => lines.push(`${index + 1}. ${option}`));
  }
  lines.push("");
}

lines.push("## On hold", "");
const onHold = workstreams.filter((item) => item.status === "on hold" && item.id !== "x-test");
if (!onHold.length) lines.push("Nothing on hold.", "");
for (const item of onHold) {
  lines.push(`### ${item.name}`, "");
  lines.push(`Status: ${item.status}`, "");
  lines.push(mdText(item.summary), "");
  lines.push(...bulletLines(item.bullets), "");
}

lines.push("## Up next", "");
const aso = workstreams.find((item) => item.id === "aso");
const xTest = workstreams.find((item) => item.id === "x-test");
const planned = workstreams.filter((item) => item.status === "planned" && item.id !== "aso");
const upNext = [...(aso ? [aso] : []), ...planned, ...(xTest ? [xTest] : [])];
if (!upNext.length) lines.push("Nothing planned.", "");
for (const item of upNext) {
  lines.push(`### ${item.name}`, "");
  lines.push(`Status: ${item.status}`, "");
  lines.push(...bulletLines(item.bullets), "");
}

lines.push("## Activity log", "");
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

writeFileSync(outPath, `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`);
console.log(`Wrote ${outPath}`);
