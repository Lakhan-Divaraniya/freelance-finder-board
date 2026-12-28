"use strict";
const $ = id => document.getElementById(id);
const keys = ["query", "status", "order", "term", "remote", "week"];
const params = new URLSearchParams(location.search);
const saved = new Set();
const storageKey = "finder:saved";
let rows = [], skill = params.get("skill") || "", limit = 12, onlySaved = false, timeout;
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(stored)) stored.forEach(id => saved.add(id));
} catch { /* Storage is optional. */ }

function tag(name, text, className) {
  const el = document.createElement(name);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}
function action(label, handler, className) {
  const el = tag("button", label, className);
  el.onclick = handler;
  return el;
}
function notify(text) {
  $("toast").textContent = text;
  clearTimeout(timeout);
  timeout = setTimeout(() => $("toast").textContent = "", 2600);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Copied to clipboard");
  } catch {
    const area = $("message").querySelector("textarea");
    area.value = text;
    $("message").showModal();
    area.select();
  }
}
function shareURL() {
  const url = new URL(location.pathname, location.origin);
  if (skill) url.searchParams.set("skill", skill);
  for (const key of keys) {
    const input = $(key);
    const value = input.type === "checkbox" ? (input.checked ? "1" : "") : input.value.trim();
    if (value) url.searchParams.set(key, value);
  }
  return url.href;
}
const format = (value, time = false) => Date.parse(value) ?
  new Date(value).toLocaleString("en-GB", {dateStyle:"medium", timeStyle:time ? "short" : undefined, timeZone:"Asia/Kolkata"}) : "Date unknown";
function question(r) {
  const asks = [];
  if (!r.indiaAllowed || r.hybridRemote) asks.push("work entirely remotely from India");
  if (r.trustGateCode !== "ask_about_duration") asks.push("invoice as an independent B2B contractor");
  if (!r.durationMonths) asks.push("start with a contract of at least six months");
  return "Hi, I’m interested in “" + r.title.trim() + "”. Is this role still open? Could I " +
    asks.join(" and ") + "? Thank you!";
}
function reason(r) {
  if (r.group === "confirmed") return "India, B2B and duration requirements met";
  if (r.group === "excluded") return r.primaryNonActionableReason || "Outside the search criteria";
  if (r.hybridRemote) return "Check whether on-site visits are required";
  if (!r.indiaAllowed) return "Ask if contractors can work from India";
  if (r.trustGateCode === "ask_about_duration") return "Confirm the initial contract runs for 6+ months";
  if (r.trustGateCode === "engagement_not_b2b") return "Confirm the client accepts B2B invoices";
  if (r.primaryNonActionableReason && r.primaryNonActionableReason !== "Needs verification") return r.primaryNonActionableReason;
  return r.durationMonths ? "Verify B2B terms" : "Verify B2B terms and contract length";
}
function updateSaved() {
  $("savedCount").textContent = rows.filter(r => saved.has(r.id)).length;
  $("saved").setAttribute("aria-pressed", onlySaved);
  $("share").hidden = onlySaved;
}
function card(r) {
  const el = tag("article");
  const body = tag("div", "", "body");
  const company = r.company || r.portal;
  const line = tag("div", "", "byline");
  line.append(tag("span", company), tag("span", format(r.postedAt)));
  const heading = tag("h3", r.title.trim());
  const facts = [...new Set([r.city, r.country].filter(x => x && x !== "Remote"))];
  body.append(line, heading, tag("p", [
    facts.join(", "), r.hybridRemote ? "Hybrid" : "Remote",
    r.durationMonths ? r.durationMonths + (r.durationMonths === 1 ? " month" : " months") : "Term unknown"
  ].filter(Boolean).join(" · ")));
  const chips = tag("div", "", "chips");
  for (const name of r.matchedSkills || []) chips.append(tag("span", name));
  body.append(chips);
  const check = tag("div", "", "check");
  const label = r.group === "excluded" ? "Not eligible" : r.group === "confirmed" ? "Confirmed" :
    r.hybridRemote ? "Hybrid" : r.indiaAllowed ? "India allowed" : "Verify location";
  check.append(tag("strong", label, label === "Confirmed" || label === "India allowed" ? "yes" : "ask"),
    tag("p", reason(r)));
  if (r.group === "check") check.append(action("Copy question", () => copy(question(r)), "link"));
  const actions = tag("div", "", "actions");
  try {
    const url = new URL(r.portalUrl);
    if (["https:", "http:"].includes(url.protocol)) {
      const open = tag("a", "View listing ↗");
      open.href = url.href;
      open.target = "_blank";
      open.rel = "noopener noreferrer";
      actions.append(open);
    }
  } catch { /* Never create a link from an invalid source URL. */ }
  const save = action(saved.has(r.id) ? "★ Saved" : "☆ Save", () => {
    if (saved.has(r.id)) saved.delete(r.id); else saved.add(r.id);
    try { localStorage.setItem(storageKey, JSON.stringify([...saved])); }
    catch { notify("Saved changes last for this tab only"); }
    if (onlySaved) return render();
    save.textContent = saved.has(r.id) ? "★ Saved" : "☆ Save";
    save.setAttribute("aria-pressed", saved.has(r.id));
    updateSaved();
  });
  save.setAttribute("aria-pressed", saved.has(r.id));
  save.setAttribute("aria-label", "Save " + r.title);
  actions.append(save, tag("small", r.portal));
  el.append(body, check, actions);
  if (r.summary) {
    const details = tag("details");
    details.append(tag("summary", "Listing preview"), tag("p", r.summary.trim() + "…"));
    el.append(details);
  }
  return el;
}
function render() {
  updateSaved();
  const tokens = $("query").value.toLowerCase().trim().split(/\s+/);
  const status = $("status").value;
  const matches = rows.filter(r => {
    if (onlySaved && !saved.has(r.id)) return false;
    if (status === "india" ? !r.indiaAllowed || r.group === "excluded" :
        status ? r.group !== status : !onlySaved && r.group === "excluded") return false;
    if (skill && !r.matchedSkills?.includes(skill)) return false;
    if ($("term").checked && !(r.durationMonths >= 6)) return false;
    if ($("remote").checked && r.hybridRemote) return false;
    if ($("week").checked && !(Date.parse(r.postedAt) >= Date.now() - 7 * 86400000)) return false;
    const blob = [r.title,r.company,r.portal,r.city,r.country,r.summary,...(r.matchedSkills || [])].join(" ").toLowerCase();
    return tokens.every(t => blob.includes(t));
  });
  if ($("order").value === "date") matches.sort((a,b) => (Date.parse(b.postedAt)||0) - (Date.parse(a.postedAt)||0));
  if ($("order").value === "term") matches.sort((a,b) => (b.durationMonths||0) - (a.durationMonths||0));
  for (const btn of $("skills").children) btn.setAttribute("aria-pressed", btn.dataset.skill === skill);
  $("results").textContent = matches.length + (onlySaved ? " saved" : "") + (matches.length === 1 ? " listing" : " listings");
  $("cards").replaceChildren(...matches.slice(0,limit).map(card));
  $("more").hidden = matches.length <= limit;
  if (!matches.length) {
    const empty = tag("section", "", "empty");
    empty.append(tag("h3", onlySaved ? "No saved listings in this view" :
      status === "confirmed" ? "No confirmed matches in this view" : "No listings match these filters"),
      tag("p", onlySaved ? "Use ☆ Save on a listing to keep it here while it’s on the board." :
      "Try a broader search and check the questions on each lead."), action("Show all leads", reset));
    $("cards").append(empty);
  }
}
function reset() {
  for (const key of keys) {
    $(key).value = "";
    $(key).checked = false;
  }
  skill = "";
  onlySaved = false;
  limit = 12;
  render();
}
async function start() {
  const [meta, data] = await Promise.all(["meta","snapshot"].map(async file => {
    const response = await fetch("./data/" + file + ".json", {cache:"no-cache"});
    if (!response.ok) throw Error(file);
    return response.json();
  }));
  for (const [key,group] of [["actionableConfirmed","confirmed"],["relevantNeedsVerification","check"],["relevantRestricted","excluded"]]) {
    rows.push(...data[key].map(r => ({...r,group})));
  }
  const stale = Date.now() - Date.parse(meta.lastSuccessfulUpdate) > 24 * 3600000;
  $("updated").textContent = (stale ? "Older snapshot · " : "Updated ") + format(meta.lastSuccessfulUpdate,true) + " IST · " +
    (meta.coverage?.partial ? "Partial scan" : "Scan details") + " · " + data.actionableConfirmed.length + " confirmed";
  $("coverage").textContent = "Scheduled every six hours. " + (meta.coverageNotice || "");
  const names = ["", ...new Set(rows.flatMap(r => r.matchedSkills || []).sort())];
  if (!names.includes(skill)) skill = "";
  for (const name of names) {
    const btn = action(name || "All skills", () => { skill = name; limit = 12; render(); });
    btn.dataset.skill = name;
    $("skills").append(btn);
  }
  for (const key of keys) {
    const input = $(key);
    if (input.type === "checkbox") input.checked = params.get(key) === "1";
    else input.value = params.get(key) || "";
    input.oninput = () => { limit = 12; render(); };
  }
  $("reset").onclick = reset;
  $("saved").onclick = () => { const next = !onlySaved; reset(); onlySaved = next; render(); };
  $("share").onclick = () => copy(shareURL());
  $("more").onclick = () => { limit += 12; render(); };
  render();
}
start().catch(() => {
  $("results").textContent = "Couldn’t load the board";
  $("cards").replaceChildren(action("Try again", () => location.reload()));
});
