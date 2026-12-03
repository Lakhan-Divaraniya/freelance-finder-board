(function () {
  const PAGE_SIZE = 12;
  const labels = globalThis.BriefHuntUiLabels || {};

  const state = {
    snapshot: null,
    meta: null,
    filter: "",
    pages: {
      confirmed: PAGE_SIZE,
      verify: PAGE_SIZE,
      restricted: PAGE_SIZE
    }
  };

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/'/g, "&#39;");
  }

  function safeHref(url) {
    if (!url || typeof url !== "string") return null;
    try {
      const u = new URL(url, window.location.href);
      if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    } catch {
      /* ignore */
    }
    return null;
  }

  function formatDate(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return String(iso);
    }
  }

  function skillMatchLabel(mode) {
    const m = String(mode || "any").toLowerCase();
    if (m === "all") return "ALL skills";
    if (m === "required_any") return "Required (any)";
    return "ANY skill";
  }

  function itemMatchesFilter(item, q) {
    if (!q) return true;
    const hay = [
      item.title,
      item.company,
      item.portal,
      item.city,
      item.country,
      item.summary,
      item.primaryNonActionableReason,
      item.trustGateCode,
      ...(item.matchedSkills || []),
      ...(item.employerRequiredSkills || []),
      ...(item.requiredSkills || [])
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  }

  function filteredBuckets() {
    const snap = state.snapshot || {
      actionableConfirmed: [],
      relevantNeedsVerification: [],
      relevantRestricted: []
    };
    const q = state.filter.trim().toLowerCase();
    return {
      confirmed: (snap.actionableConfirmed || []).filter((i) => itemMatchesFilter(i, q)),
      verify: (snap.relevantNeedsVerification || []).filter((i) => itemMatchesFilter(i, q)),
      restricted: (snap.relevantRestricted || []).filter((i) => itemMatchesFilter(i, q))
    };
  }

  function eligibilityText(item) {
    if (labels.eligibilityFriendly) {
      const friendly = labels.eligibilityFriendly(item);
      if (friendly) return friendly;
    }
    if (item.primaryNonActionableReason) return String(item.primaryNonActionableReason);
    if (item.presentationGroup === "actionableConfirmed" || item.actionableConfirmed) {
      return "Meets India-remote · B2B · 6+ months criteria";
    }
    return null;
  }

  function cardHtml(item) {
    const openUrl =
      safeHref(item.portalUrl) ||
      safeHref(item.applyUrl) ||
      safeHref(item.url);
    const source = labels.sourceHostLabel
      ? labels.sourceHostLabel(item.portalUrl, item.portal)
      : item.portal || "Listing";
    const remoteMode =
      item.hybridRemote
        ? "Hybrid"
        : item.remoteJob || item.remote
          ? "Remote"
          : "On-site";
    const duration = labels.durationFriendly
      ? labels.durationFriendly(item)
      : item.durationMonths
        ? `About ${item.durationMonths}+ months`
        : null;
    const matchLine = labels.matchSentence
      ? labels.matchSentence(item)
      : item.summary || "";
    const restriction = eligibilityText(item);
    const tech = labels.employerTechChips ? labels.employerTechChips(item) || [] : [];
    const techChips = tech
      .slice(0, 6)
      .map((s) => `<span class="skill-tag">${escapeHtml(s)}</span>`)
      .join("");
    const postingLoc = [item.city, item.country].filter(Boolean).join(", ") || "—";
    const permitted = item.geoEligibility?.permittedApplicantLocations || [];
    let locationLabel = postingLoc;
    if (permitted.length) {
      locationLabel = `${postingLoc} · Applicants: ${permitted.slice(0, 4).join(", ")}`;
    } else if (item.city || item.country) {
      locationLabel = `Advertised: ${postingLoc}`;
    }

    return `
      <article class="card project-card">
        <h3>${escapeHtml(item.title || "Untitled listing")}</h3>
        ${
          restriction
            ? `<p class="card-eligibility">${escapeHtml(restriction)}</p>`
            : ""
        }
        <p class="card-listing-link">
          ${
            openUrl
              ? `<a href="${escapeAttr(openUrl)}" target="_blank" rel="noopener noreferrer">Original listing</a>`
              : `<span>Original listing link missing</span>`
          }
          ${item.portal === "Himalayas" && safeHref(item.applyUrl) ? ` · <a href="${escapeAttr(safeHref(item.applyUrl))}" target="_blank" rel="noopener noreferrer">Apply via Himalayas</a>` : ""}
        </p>
        <div class="meta-pills">
          <span class="pill portal">${escapeHtml(source)}</span>
          <span class="pill">${escapeHtml(remoteMode)}</span>
          ${duration ? `<span class="pill">${escapeHtml(duration)}</span>` : ""}
        </div>
        <p class="history-meta">${escapeHtml(item.company || "Company not listed")} · ${escapeHtml(locationLabel)}</p>
        ${
          item.postedAt
            ? `<p class="history-meta">Posted ${escapeHtml(formatDate(item.postedAt))}</p>`
            : ""
        }
        ${matchLine ? `<p class="match-line">${escapeHtml(matchLine)}</p>` : ""}
        ${techChips ? `<div class="skills-line">${techChips}</div>` : ""}
        <details class="card-details">
          <summary>View details</summary>
          <div class="card-details-body">
            ${
              item.summary
                ? `<p>${escapeHtml(String(item.summary).slice(0, 400))}</p>`
                : ""
            }
            ${
              item.durationEvidence
                ? `<p><strong>Contract evidence:</strong> ${escapeHtml(String(item.durationEvidence).slice(0, 280))}</p>`
                : ""
            }
          </div>
        </details>
        <div class="card-actions">
          ${
            openUrl
              ? `<a class="btn primary" href="${escapeAttr(openUrl)}" target="_blank" rel="noopener noreferrer">Open project</a>`
              : ""
          }
        </div>
      </article>
    `;
  }

  function renderPaged(el, moreBtn, items, pageKey) {
    if (!el) return;
    const limit = state.pages[pageKey] || PAGE_SIZE;
    const shown = items.slice(0, limit);
    el.innerHTML = shown.map(cardHtml).join("");
    if (moreBtn) {
      const hasMore = items.length > shown.length;
      moreBtn.hidden = !hasMore;
      moreBtn.disabled = !hasMore;
    }
  }

  function renderBoard() {
    const buckets = filteredBuckets();
    const totalConfirmed = (state.snapshot?.actionableConfirmed || []).length;
    const filterActive = Boolean(state.filter.trim());

    $("confirmed-count").textContent = String(buckets.confirmed.length);
    $("verify-count").textContent = String(buckets.verify.length);
    $("restricted-count").textContent = String(buckets.restricted.length);

    const emptyEl = $("confirmed-empty");
    if (emptyEl) {
      const showEmpty =
        buckets.confirmed.length === 0 && (!filterActive || totalConfirmed === 0);
      emptyEl.hidden = !showEmpty;
      if (showEmpty && filterActive && totalConfirmed === 0) {
        emptyEl.querySelector("p") &&
          (emptyEl.querySelector("p").textContent =
            "No scanned listing met every requirement for Confirmed.");
      } else if (showEmpty && filterActive) {
        emptyEl.hidden = true;
      }
    }

    renderPaged($("confirmed-results"), $("confirmed-more"), buckets.confirmed, "confirmed");
    renderPaged($("verify-results"), $("verify-more"), buckets.verify, "verify");
    renderPaged(
      $("restricted-results"),
      $("restricted-more"),
      buckets.restricted,
      "restricted"
    );

    const counts = $("counts-line");
    if (counts) {
      const prefix = filterActive ? "Showing" : "Snapshot";
      counts.textContent = `${prefix}: ${buckets.confirmed.length} confirmed · ${buckets.verify.length} need verification · ${buckets.restricted.length} not eligible`;
    }
  }

  function renderMeta() {
    const meta = state.meta || {};
    const ef = meta.effectiveFilters || {};
    const summary =
      meta.marketWorkSummary ||
      (labels.marketWorkSummary ? labels.marketWorkSummary(ef) : "") ||
      "Criteria unavailable";
    $("market-summary").textContent = summary;
    $("skill-match-mode").textContent = skillMatchLabel(
      meta.skillMatchMode || ef.skillMatchMode
    );
    $("last-update").textContent = meta.lastSuccessfulUpdate
      ? formatDate(meta.lastSuccessfulUpdate)
      : "No successful update yet";

    const notice = $("coverage-notice");
    if (meta.coverageNotice) {
      notice.hidden = false;
      notice.textContent = meta.coverageNotice;
    } else {
      notice.hidden = true;
      notice.textContent = "";
    }
  }

  async function loadJson(relPath) {
    const res = await fetch(relPath, { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to load ${relPath} (${res.status})`);
    return res.json();
  }

  function wireControls() {
    const filter = $("board-filter");
    if (filter) {
      filter.addEventListener("input", () => {
        state.filter = filter.value || "";
        state.pages.confirmed = PAGE_SIZE;
        state.pages.verify = PAGE_SIZE;
        state.pages.restricted = PAGE_SIZE;
        renderBoard();
      });
    }

    const moreMap = [
      ["confirmed-more", "confirmed"],
      ["verify-more", "verify"],
      ["restricted-more", "restricted"]
    ];
    for (const [id, key] of moreMap) {
      const btn = $(id);
      if (!btn) continue;
      btn.addEventListener("click", () => {
        state.pages[key] += PAGE_SIZE;
        renderBoard();
        btn.focus();
      });
    }
  }

  async function init() {
    wireControls();
    try {
      const [meta, snapshot] = await Promise.all([
        loadJson("./data/meta.json"),
        loadJson("./data/snapshot.json")
      ]);
      state.meta = meta;
      state.snapshot = snapshot;
      renderMeta();
      renderBoard();
    } catch (err) {
      $("market-summary").textContent =
        "Board data is missing. Run npm run export:public-board first.";
      $("coverage-notice").hidden = false;
      $("coverage-notice").textContent = err.message || String(err);
      state.snapshot = {
        actionableConfirmed: [],
        relevantNeedsVerification: [],
        relevantRestricted: []
      };
      renderBoard();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
