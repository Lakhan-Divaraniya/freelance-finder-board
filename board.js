"use strict";
const $ = id => document.getElementById(id);
const keys = ["query", "status", "order", "short", "tech", "term", "remote", "week", "paid", "all", "market", "track"];
const params = new URLSearchParams(location.search);
let originFilter = "";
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
  if (originFilter) url.searchParams.set("source",originFilter);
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
  if (r.durationMonths > 0 && r.durationMonths < 6) return "Hi, I’m interested in “" + r.title.trim() + "”. Could you confirm the project scope, start date, rate and permitted contractor locations?";
  if (r.careerBoard || r.globalLead || ($("market").value && $("market").value !== "IN")) {
    const code = $("market").value;
    const base = discovery.countries[code] || (r.indiaAllowed && !code ? "India" : "");
    return "Hi, I’m interested in “" + r.title.trim() + "”. Is the role still open to independent B2B contractors" +
      (base ? " working remotely from " + base : "") + "? Could you confirm the permitted work locations, initial term and rate?";
  }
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
  if (r.careerBoard) return r.primaryNonActionableReason || "Check independent contractor terms";
  if (r.globalLead) return r.durationMonths ? "Confirm B2B terms and working hours" : "Confirm B2B terms and contract length";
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
  originFilter = ["careers","freelance"].includes(state.get("source")) ? state.get("source") : "";
  skills = new Set(state.getAll("skill").filter(Boolean));
  for (const key of keys) {
    const input = $(key);
    if (input.type === "checkbox") input.checked = state.get(key) === "1";
    else {
      const v = state.get(key) || "";
      if (v && (key === "market" || key === "track") && ![...input.options].some(o=>o.value===v)) {
        input.append(new Option(v.slice(0,60) + " (0)",v));
      }
      input.value = v;
    }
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
    const label = [originFilter === "careers" ? "Career pages" : originFilter === "freelance" ? "Freelance wording" : "", $("market").value, $("track").value, [...skills].sort().join($("all").checked ? " + " : " / "), $("query").value.trim(), $("status").selectedOptions[0]?.text,
      ...["tech","short","term","remote","week","paid"].filter(k => $(k).checked).map(k => $(k).parentNode.textContent.trim()),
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
  if (r.careerBoard) line.append(tag("strong","Career page","direct"));
  const heading = tag("h3", r.title.trim());
  const locations = (r.countryCodes || []).map(code=>discovery.countries[code]).filter(Boolean);
  const selectedCountry = discovery.countries[$("market").value];
  const location = locations.includes(selectedCountry) ? selectedCountry : locations[0];
  const facts = [...new Set([r.city, r.country].filter(x => x && x !== "Remote"))];
  body.append(line, heading, tag("p", [
    locations.length > 1 ? location + " + " + (locations.length-1) + " more countries" : facts.join(", "), r.hybridRemote ? "Hybrid" : "Remote",
    r.durationMonths ? r.durationMonths + (r.durationMonths === 1 ? " month" : " months") : "Term unknown"
  ].filter(Boolean).join(" · ")));
  const chips = tag("div", "", "chips");
  const tags = [...(r.matchedSkills || [])].sort((a,b)=>Number(skills.has(b))-Number(skills.has(a)));
  for (const name of tags.slice(0,5)) chips.append(tag("span", name,skills.has(name) ? "match" : ""));
  if (tags.length>5) chips.append(tag("span","+" + (tags.length-5)));
  if (newIds.has(r.id)) line.prepend(tag("strong","New","new"));
  if (r.publicPay) body.append(tag("strong",r.publicPay,"pay"));
  if (r.freelanceTitle && !r.careerEvidence) chips.prepend(tag("span","Freelance wording","kind"));
  if (r.careerEvidence) chips.prepend(tag("span",r.careerEvidence,"kind"));
  body.append(chips);
  const check = tag("div", "", "check");
  const label = r.group === "excluded" ? "Not eligible" : r.group === "confirmed" ? "Confirmed" :
    r.hybridRemote ? "Hybrid" : r.worldwide ? "Worldwide" :
    r.indiaAllowed && (!$("market").value || $("market").value === "IN") ? "India allowed" :
    locations.length ? "Location listed" : "Verify location";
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
  const countryCode = $("market").value;
  const employerLink = r.locationLinks?.[countryCode] || r.careerUrl || r.portalUrl;
  if (r.careerBoard) sourceLink(employerLink,"View opening ↗");
  else sourceLink(r.applyUrl || r.portalUrl, r.applyUrl ? "Apply ↗" : "View listing ↗");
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
  if (r.portal === "Career page") actions.append(tag("small","via " + r.careerProvider));
  else sourceLink(r.portalUrl,r.portal + " ↗");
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
  if (r.summary || locations.length || r.careerBoard) {
    const details = tag("details");
    details.append(tag("summary", "Why this matched"), tag("p", (r.summary || "").trim() + (r.summary?.length >= 279 ? "…" : "")));
    if (r.careerBoard) {
      details.append(tag("p","Listed on the employer’s " + r.careerProvider + " board. Confirm the role is still open before applying."));
      if (new Set(Object.values(r.locationLinks || {})).size>1) {
        for (const [code,href] of Object.entries(r.locationLinks)) {
          if (!/^https:\/\//.test(href)) continue;
          const a = tag("a",discovery.countries[code] + " ↗");
          a.href = href;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          details.append(a);
        }
      }
    }
    if (locations.length) details.append(tag("p","Applicant locations · " + locations.join(", ")));
    for (const name of r.matchedSkills || []) {
      const evidence = r.skillMatchEvidence?.find(x => x.skill.toLowerCase() === name.toLowerCase());
      if (evidence?.source) details.append(tag("p",name + " · " + evidence.source));
    }
    if (r.durationEvidence) details.append(tag("p","Term evidence · " + r.durationEvidence));
    el.append(details);
  }
  return el;
}
let discovery = {countries:{},regions:{},stacks:{}};
function matchesMarket(row, market) {
  if (!market) return true;
  if (market === "worldwide") return !!row.worldwide;
  if (market === "IN") return !!row.indiaAllowed;
  return (row.countryCodes || []).some(c => c === market || discovery.regions[c] === market);
}
function setupDiscovery(meta) {
  discovery = meta.discovery || discovery;
  const active = rows.filter(r=>r.group!=="excluded");
  const names = new Set([...rows,...[...records.values()].map(x=>x.row)].flatMap(r=>r.matchedSkills || []));
  const categories = Object.entries(discovery.stacks);
  const codes = [...new Set(active.flatMap(r=>r.countryCodes || []))].filter(c=>discovery.countries[c]);
  function addGroup(label,values) {
    const group = tag("optgroup");
    group.label = label;
    for (const [value,name] of values) {
      const count = active.filter(r=>matchesMarket(r,value)).length;
      if (count) group.append(new Option(name + " (" + count + ")",value));
    }
    $("market").append(group);
  }
  addGroup("Regions",[["worldwide","Worldwide only"],...[...new Set(Object.values(discovery.regions))].map(r=>[r,r])]);
  addGroup("Applicant countries",codes.map(c=>[c,discovery.countries[c]]).sort((a,b)=>a[1].localeCompare(b[1])));
  for (const [label,stack] of categories) {
    const count = active.filter(r=>r.matchedSkills.some(s=>stack.includes(s))).length;
    $("track").append(new Option(label + " (" + count + ")",label));
  }
  const feeds = ["Short projects","Tech skills","Freelance","Careers",...new Set(Object.values(discovery.regions)),...Object.keys(discovery.stacks)];
  if (feeds.length) {
    const select = tag("select");
    select.setAttribute("aria-label","Choose a region or specialty feed");
    for (const name of feeds) select.append(new Option(name,name));
    $("subscriptions").append(select,action("Copy selected feed",()=>{
      const slug = select.value.toLowerCase().replaceAll(" & ","-").replaceAll(" ","-");
      copy(new URL("./feeds/" + slug + ".xml",location.href).href);
    }));
  }
  const quick = ["","LLM","AI agents","Python","React","TypeScript","Java","AWS","Kubernetes","Next.js"];
  function buttonFor(name) {
    const btn = action(name || "All skills", () => {
      if (!name) skills.clear();
      else if (skills.has(name)) skills.delete(name);
      else skills.add(name);
      newIds.clear();
      limit = 12;
      render();
    });
    btn.dataset.skill = name;
    return btn;
  }
  for (const name of ["", ...new Set([...quick.slice(1),...names])]) {
    if (!name || names.has(name)) {
      const btn = buttonFor(name);
      btn.dataset.quick = String(quick.includes(name));
      $("skills").append(btn);
    }
  }
  const extra = [...names].filter(name=>!categories.some(([,list])=>list.includes(name)));
  if (extra.length) categories.push(["Other",extra]);
  for (const [label,list] of categories) {
    const group = tag("section");
    group.append(tag("h3",label));
    for (const name of list.filter(s=>names.has(s)).sort()) {
      const button = buttonFor(name);
      button.append(tag("small",String(active.filter(r=>r.matchedSkills.includes(name)).length)));
      group.append(button);
    }
    if (group.children.length > 1) $("groups").append(group);
  }
  function searchCatalog() {
    const term = $("findSkill").value.trim().toLowerCase();
    let count = 0;
    for (const section of $("groups").children) {
      const category = section.firstChild.textContent.toLowerCase().includes(term);
      for (const button of section.querySelectorAll("button")) {
        button.hidden = !category && !button.dataset.skill.toLowerCase().includes(term);
        if (!button.hidden) count++;
      }
      section.hidden = !section.querySelector("button:not([hidden])");
    }
    $("groups").classList.toggle("noMatches",!count);
  }
  $("findSkill").oninput = searchCatalog;
  $("browse").textContent = "Browse " + names.size + " skills";
  $("browse").onclick = () => {
    $("catalog").hidden = !$("catalog").hidden;
    $("browse").setAttribute("aria-expanded",!$("catalog").hidden);
    if (!$("catalog").hidden) {
      $("findSkill").value = "";
      searchCatalog();
      $("findSkill").focus();
    }
  };
  $("done").onclick = () => { $("browse").click(); $("results").focus(); };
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
    if (state.get("source") === "careers" && !r.careerBoard) return false;
    if (state.get("source") === "freelance" && !r.freelanceTitle && r.careerEvidence !== "Freelance wording") return false;
    if (!matchesMarket(r,state.get("market"))) return false;
    const track = state.get("track");
    if (track && !r.matchedSkills?.some(s=>discovery.stacks[track]?.includes(s))) return false;
    const mode = state.get("all") === "1" ? "every" : "some";
    if (selected.length && !selected[mode](name => r.matchedSkills?.includes(name))) return false;
    if (state.get("tech") === "1" && !r.matchedSkills?.some(skill=>!discovery.roleSkills?.includes(skill))) return false;
    if (state.get("short") === "1" && !(r.durationMonths >= 1 && r.durationMonths < 6)) return false;
    if (state.get("term") === "1" && !(r.durationMonths >= 6)) return false;
    if (state.get("remote") === "1" && r.hybridRemote) return false;
    if (state.get("paid") === "1" && !r.publicPay) return false;
    if (state.get("week") === "1" && !(Date.parse(r.postedAt) >= Date.now() - 7 * 86400000)) return false;
    const blob = [r.title,r.company,r.portal,r.city,r.country,r.summary,r.publicPay,...(r.countryCodes || []).map(c=>discovery.countries[c]),...(r.matchedSkills || [])].join(" ").toLowerCase();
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
  for (const btn of $("origins").children) btn.setAttribute("aria-pressed",btn.dataset.origin===originFilter);
  $("sourceNote").hidden = !originFilter;
  $("sourceNote").textContent = originFilter === "freelance" ?
    "The job title or employer posting mentions freelance or independent contractor work. Verify the terms with the client." :
    "These roles come from company hiring pages. A contract can also mean fixed-term employment. Check B2B terms before applying.";
  const status = state.get("status");
  const matches = filterRows(list, state, onlySaved);
  if (!onlySaved) {
    matches.sort((a,b) => Number(newIds.has(b.id)) - Number(newIds.has(a.id)));
    if (location.href !== shareURL()) history.replaceState(null, "", shareURL());
  }
  for (const btn of document.querySelectorAll("[data-skill]")) {
    const selected = btn.dataset.skill ? skills.has(btn.dataset.skill) : !skills.size;
    btn.setAttribute("aria-pressed", selected);
    if (btn.dataset.quick) btn.hidden = !selected && btn.dataset.quick !== "true";
  }
  $("done").textContent = "Show " + matches.length + " results";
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
  const careerStats = meta.careers;
  $("directCount").textContent = rows.filter(r=>r.careerBoard).length;
  $("explicitCount").textContent = rows.filter(r=>r.freelanceTitle || r.careerEvidence==="Freelance wording").length;
  $("careerFeed").onclick = () => copy(new URL("./feeds/careers.xml",location.href).href);
  for (const btn of $("origins").children) btn.onclick = () => {
    originFilter = btn.dataset.origin;
    newIds.clear();
    limit = 12;
    render();
  };
  if (careerStats) $("careerCoverage").textContent = "Last rotation · " + careerStats.succeeded + " of " +
    careerStats.scheduled + " career boards read · " + careerStats.vacancies.toLocaleString() +
    " openings screened. Active boards rotate over four scans and previously empty boards over 28. Boards with published leads are checked each scan.";
  $("marketCoverage").textContent = "Job board results read before deduplication · " +
    Object.entries(meta.discovery?.coverage || {}).map(([name,stats]) =>
      name + " " + stats.downloaded.toLocaleString() + (stats.failed ? " (partial)" : "")).join(" · ");
  $("coverage").textContent = "Scheduled every six hours. " + (meta.coverageNotice || "");
  setupDiscovery(meta);
  for (const key of keys) {
    $(key).oninput = () => {
      if (key === "short" && $("short").checked) $("term").checked = false;
      if (key === "term" && $("term").checked) $("short").checked = false;
      limit = 12;
      newIds.clear();
      render();
    };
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
