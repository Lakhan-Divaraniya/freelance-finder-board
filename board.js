"use strict";
const $ = id => document.getElementById(id);
const keys = ["query", "status", "order", "term", "remote", "week", "paid", "all"];
const params = new URLSearchParams(location.search);
let rows = [], skills = new Set(), limit = 12, onlySaved = false, timeout;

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
  for (const name of [...skills].sort()) url.searchParams.append("skill", name);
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
const stages = ["Saved", "Contacted", "Applied", "Interview", "Offer", "Closed"];
const trackerKey = "finder:tracker:v1", watchKey = "finder:watch:v1";
let stageFilter = "", editing, returnSearch, newIds = new Set();
function readList(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}
function storeList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    return true;
  } catch {
    notify("Storage unavailable. Changes will last for this tab only.");
    return false;
  }
}
const records = new Map(readList(trackerKey).filter(x => x?.row?.id).map(x => [x.row.id,x]));
const watches = readList(watchKey).filter(x => typeof x?.query === "string" && Array.isArray(x.seen));
function persist() {
  return storeList(trackerKey, [...records.values()]);
}
function today() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
}
function due(record) {
  return record.stage !== "Closed" && record.follow && record.follow <= today();
}
function updateSaved() {
  $("savedCount").textContent = records.size;
  $("saved").setAttribute("aria-pressed", onlySaved);
  $("tracker").hidden = !onlySaved;
  $("filters").hidden = onlySaved && $("narrow").getAttribute("aria-expanded") !== "true";
  $("scan").hidden = onlySaved;
  document.body.classList.toggle("tracking",onlySaved);
  $("tools").hidden = onlySaved;
  $("export").disabled = !records.size;
  $("stages").replaceChildren(...["All", ...stages].map(stage => {
    const value = stage === "All" ? "" : stage;
    const count = [...records.values()].filter(x => !value || x.stage === stage).length;
    const button = action(stage + " " + count, () => { stageFilter = value; limit = 12; render(); });
    button.setAttribute("aria-pressed", stageFilter === value);
    return button;
  }));
}
function edit(row) {
  editing = row;
  const record = records.get(row.id);
  $("editing").textContent = row.title;
  $("follow").value = record?.follow || "";
  $("stage").value = record?.stage || stages[0];
  $("notes").value = record?.notes || "";
  $("editor").showModal();
}
function exportCSV() {
  function quote(value) {
    let s = String(value ?? "");
    if (/^[\s\uFEFF]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"','""') + '"';
  }
  const table = [["Role","Company","Stage","Follow up","Notes","Pay","Source","Listing","On board"]];
  for (const {row,stage,follow,notes} of records.values()) {
    table.push([row.title,row.company,stage,follow,notes,row.publicPay,row.portal,row.portalUrl,
      rows.some(r => r.id === row.id) ? "Yes" : "No"]);
  }
  const text = table.map(line => line.map(quote).join(",")).join("\r\n");
  const link = tag("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF",text],{type:"text/csv;charset=utf-8"}));
  link.download = "freelance-tracker-" + today() + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function applySearch(search) {
  const state = new URLSearchParams(search);
  skills = new Set(state.getAll("skill").filter(Boolean));
  for (const key of keys) {
    const input = $(key);
    if (input.type === "checkbox") input.checked = state.get(key) === "1";
    else input.value = state.get(key) || "";
  }
  limit = 12;
  stageFilter = "";
  $("due").checked = false;
  newIds.clear();
}
function toggleTracker() {
  if (!onlySaved) returnSearch = new URL(shareURL()).search;
  onlySaved = !onlySaved;
  applySearch(onlySaved ? "" : returnSearch);
  toggleWatch(false);
  render();
}
function toggleWatch(open) {
  $("watch").hidden = !open;
  $("alerts").setAttribute("aria-expanded",open);
}
function drawWatches() {
  let total = 0;
  $("watchList").replaceChildren();
  if (!watches.length) $("watchList").append(tag("p","Choose filters and use Save search to follow a role."));
  for (const watch of watches) {
    const hits = filterRows(rows, new URLSearchParams(watch.query));
    const fresh = hits.filter(r => !watch.seen.includes(r.id));
    total += fresh.length;
    const line = tag("div","","watchRow");
    line.append(action(watch.label, () => {
      onlySaved = false;
      applySearch(watch.query);
      newIds = new Set(fresh.map(r => r.id));
      watch.seen = hits.map(r => r.id);
      storeList(watchKey,watches);
      toggleWatch(false);
      drawWatches();
      render();
    }), tag("span", hits.length + " matches · " + fresh.length + " new"),
    action("Remove", () => {
      watches.splice(watches.indexOf(watch),1);
      storeList(watchKey,watches);
      drawWatches();
    }));
    $("watchList").append(line);
  }
  $("changes").textContent = total ? total + " new" : "";
}
function pin() {
  const query = new URL(shareURL()).search;
  if (!watches.some(w => w.query === query)) {
    const label = [[...skills].sort().join($("all").checked ? " + " : " / "), $("query").value.trim(), $("status").selectedOptions[0]?.text,
      ...["term","remote","week","paid"].filter(k => $(k).checked).map(k => $(k).parentNode.textContent.trim()),
      $("order").selectedOptions[0]?.text].filter(Boolean).join(" · ");
    watches.push({query,label,seen:filterRows(rows,new URLSearchParams(query)).map(r=>r.id)});
    storeList(watchKey,watches);
  }
  drawWatches();
  toggleWatch(true);
  $("watch").scrollIntoView({block:"center"});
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
  if (newIds.has(r.id)) line.prepend(tag("strong","New","new"));
  if (r.publicPay) body.append(tag("strong",r.publicPay,"pay"));
  body.append(chips);
  const check = tag("div", "", "check");
  const label = r.group === "excluded" ? "Not eligible" : r.group === "confirmed" ? "Confirmed" :
    r.hybridRemote ? "Hybrid" : r.indiaAllowed ? "India allowed" : "Verify location";
  check.append(tag("strong", label, label === "Confirmed" || label === "India allowed" ? "yes" : "ask"),
    tag("p", reason(r)));
  if (r.group === "check") check.append(action("Copy question", () => copy(question(r)), "link"));
  const actions = tag("div", "", "actions");
  function sourceLink(url, label) {
    try {
      const dest = new URL(url);
      if (!["https:", "http:"].includes(dest.protocol)) return;
      const link = tag("a", label);
      link.href = dest.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      actions.append(link);
    } catch { /* Missing or malformed destination. */ }
  }
  sourceLink(r.applyUrl || r.portalUrl, r.applyUrl ? "Apply ↗" : "View listing ↗");
  const record = records.get(r.id);
  const save = action(record ? "★ " + record.stage : "☆ Save", () => {
    if (records.has(r.id)) return edit(r);
    records.set(r.id, {row:r,stage:"Saved",follow:"",notes:""});
    const stored = persist();
    updateSaved();
    save.textContent = "★ Saved";
    save.setAttribute("aria-label", "Track " + r.title);
    save.setAttribute("aria-pressed","true");
    if (stored) notify("Saved to your tracker");
  });
  save.setAttribute("aria-pressed", !!record);
  save.setAttribute("aria-label", (record ? "Track " : "Save ") + r.title);
  actions.append(save);
  sourceLink(r.portalUrl,r.portal + " ↗");
  el.append(body, check, actions);
  if (onlySaved) {
    const log = tag("div","","log");
    if (!rows.some(row => row.id === r.id)) log.append(tag("strong","Outside the latest scan · check availability"));
    if (record.follow) log.append(tag("span","Follow up " + record.follow, due(record) ? "due" : ""));
    if (record.notes) log.append(tag("p",record.notes));
    log.append(action("Edit application", () => edit(r)), action("Remove", () => {
      if ((record.notes || record.follow || record.stage !== "Saved") && !confirm("Remove this application and its notes?")) return;
      records.delete(r.id);
      persist();
      render();
    }));
    el.append(log);
  }
  if (r.summary) {
    const details = tag("details");
    details.append(tag("summary", "Why this matched"), tag("p", r.summary.trim() + "…"));
    for (const name of r.matchedSkills || []) {
      const evidence = r.skillMatchEvidence?.find(x => x.skill.toLowerCase() === name.toLowerCase());
      if (evidence?.source) details.append(tag("p",name + " · " + evidence.source));
    }
    if (r.durationEvidence) details.append(tag("p","Term evidence · " + r.durationEvidence));
    el.append(details);
  }
  return el;
}
function filterRows(list, state, tracking = false) {
  const tokens = (state.get("query") || "").toLowerCase().trim().split(/\s+/);
  const status = state.get("status"), selected = state.getAll("skill");
  const matches = list.filter(r => {
    if (tracking) {
      const record = records.get(r.id);
      if (stageFilter && record.stage !== stageFilter) return false;
      if ($("due").checked && !due(record)) return false;
    }
    if (status === "india" ? !r.indiaAllowed || r.group === "excluded" :
        status ? r.group !== status : !tracking && r.group === "excluded") return false;
    const mode = state.get("all") === "1" ? "every" : "some";
    if (selected.length && !selected[mode](name => r.matchedSkills?.includes(name))) return false;
    if (state.get("term") === "1" && !(r.durationMonths >= 6)) return false;
    if (state.get("remote") === "1" && r.hybridRemote) return false;
    if (state.get("paid") === "1" && !r.publicPay) return false;
    if (state.get("week") === "1" && !(Date.parse(r.postedAt) >= Date.now() - 7 * 86400000)) return false;
    const blob = [r.title,r.company,r.portal,r.city,r.country,r.summary,r.publicPay,...(r.matchedSkills || [])].join(" ").toLowerCase();
    return tokens.every(t => blob.includes(t));
  });
  if (state.get("order") === "date") matches.sort((a,b) => (Date.parse(b.postedAt)||0) - (Date.parse(a.postedAt)||0));
  else if (state.get("order") === "term") matches.sort((a,b) => (b.durationMonths||0) - (a.durationMonths||0));
  else if (tracking) matches.sort((a,b) => Number(!!due(records.get(b.id))) - Number(!!due(records.get(a.id))));
  return matches;
}
function render() {
  updateSaved();
  const list = onlySaved ? [...records.values()].map(x => x.row) : rows;
  const state = new URL(shareURL()).searchParams;
  const status = state.get("status");
  const matches = filterRows(list, state, onlySaved);
  if (!onlySaved) {
    matches.sort((a,b) => Number(newIds.has(b.id)) - Number(newIds.has(a.id)));
    if (location.href !== shareURL()) history.replaceState(null, "", shareURL());
  }
  for (const btn of $("skills").children) btn.setAttribute("aria-pressed", btn.dataset.skill ? skills.has(btn.dataset.skill) : !skills.size);
  $("results").textContent = matches.length + (onlySaved ? " saved" : "") + (matches.length === 1 ? " listing" : " listings");
  $("cards").replaceChildren(...matches.slice(0,limit).map(card));
  $("more").hidden = matches.length <= limit;
  if (!matches.length) {
    const empty = tag("section", "", "empty");
    empty.append(tag("h3", onlySaved ? "No saved listings in this view" :
      status === "confirmed" ? "No confirmed matches in this view" : "No listings match these filters"),
      tag("p", onlySaved ? "Use ☆ Save to start tracking a lead, or clear your filters." :
      "Try a broader search and check the questions on each lead."), action("Show all leads", reset));
    $("cards").append(empty);
  }
}
function reset() {
  applySearch("");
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
  // Keep stages and notes in sync when another board tab changes them.
  window.addEventListener("storage", event => {
    if (event.key === trackerKey || event.key === null) {
      records.clear();
      for (const entry of readList(trackerKey)) if (entry?.row?.id) records.set(entry.row.id,entry);
      render();
    }
    if (event.key === watchKey || event.key === null) {
      watches.splice(0,watches.length,...readList(watchKey));
      drawWatches();
    }
  });
  const previous = new Set(readList("finder:saved"));
  for (const row of rows) {
    if (records.has(row.id)) records.get(row.id).row = row;
    else if (previous.has(row.id)) records.set(row.id,{row,stage:"Saved",follow:"",notes:""});
  }
  if (records.size && previous.size && persist()) {
    try { localStorage.removeItem("finder:saved"); } catch {}
  }
  const stale = Date.now() - Date.parse(meta.lastSuccessfulUpdate) > 24 * 3600000;
  $("updated").textContent = (stale ? "Older snapshot · " : "Updated ") + format(meta.lastSuccessfulUpdate,true) + " IST · " +
    (meta.coverage?.partial ? "Partial scan" : "Scan details") + " · " + data.actionableConfirmed.length + " confirmed";
  $("coverage").textContent = "Scheduled every six hours. " + (meta.coverageNotice || "");
  const names = ["", ...new Set([...rows,...[...records.values()].map(x => x.row)].flatMap(r => r.matchedSkills || []).sort())];

  for (const name of names) {
    const btn = action(name || "All skills", () => {
      if (!name) skills.clear();
      else if (skills.has(name)) skills.delete(name);
      else skills.add(name);
      newIds.clear();
      limit = 12;
      render();
    });
    btn.dataset.skill = name;
    $("skills").append(btn);
  }
  for (const key of keys) {
    $(key).oninput = () => { limit = 12; newIds.clear(); render(); };
  }
  for (const stage of stages) $("stage").append(new Option(stage,stage));
  $("cancel").onclick = () => $("editor").close();
  $("editForm").onsubmit = e => {
    e.preventDefault();
    records.set(editing.id,{row:editing,stage:$("stage").value,follow:$("follow").value,notes:$("notes").value});
    persist();
    $("editor").close();
    render();
  };
  $("narrow").onclick = () => {
    $("narrow").setAttribute("aria-expanded",$("filters").hidden);
    updateSaved();
  };
  $("due").onchange = () => { limit = 12; render(); };
  $("export").onclick = exportCSV;
  $("alerts").onclick = () => {
    const open = $("watch").hidden;
    if (onlySaved) toggleTracker();
    toggleWatch(open);
  };
  $("pin").onclick = pin;
  $("allFeed").onclick = () => copy(new URL("./feed.xml",location.href).href);
  $("indiaFeed").onclick = () => copy(new URL("./india.xml",location.href).href);
  $("reset").onclick = () => { applySearch(""); render(); };
  $("saved").onclick = $("back").onclick = toggleTracker;
  for (const [key, query] of [["indiaQuick","status=india"],["payQuick","paid=1"],["freshQuick","week=1"]]) {
    $(key).querySelector("b").textContent = filterRows(rows,new URLSearchParams(query)).length;
    $(key).onclick = () => {
      onlySaved = false;
      toggleWatch(false);
      applySearch(query);
      render();
      $("results").scrollIntoView({block:"start"});
    };
  }
  drawWatches();
  applySearch(params);
  $("share").onclick = () => copy(shareURL());
  $("more").onclick = () => { limit += 12; render(); };
  render();
}
start().catch(() => {
  $("results").textContent = "Couldn’t load the board";
  $("cards").replaceChildren(action("Try again", () => location.reload()));
});
