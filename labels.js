/**
 * Slim visitor labels for the static public board.
 * Subset of public/ui-labels.js — no buyer/DC360 maps.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BriefHuntUiLabels = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function presentationGroupLabel(group) {
    const g = String(group || "").toLowerCase();
    const map = {
      actionable_confirmed: "Suitable project",
      actionableconfirmed: "Suitable project",
      relevant_restricted: "Relevant — eligibility restriction",
      relevantrestricted: "Relevant — eligibility restriction",
      relevant_needs_verification: "Needs confirmation",
      relevantneedsverification: "Needs confirmation",
      confirmed: "Suitable project",
      potential: "Needs confirmation"
    };
    return map[g] || null;
  }

  function humanizeToken(token) {
    const t = String(token || "").trim();
    if (!t) return "";
    const map = {
      german_residency: "German residency required",
      germany_residency: "German residency required",
      eu_residency: "EU residency required",
      nationality_required: "Nationality requirement",
      work_permit: "Work permit required",
      onsite_only: "On-site only",
      verification_pending: "Details need confirmation",
      location_unknown: "Residence not stated",
      location_restricted: "Location restricted"
    };
    if (map[t]) return map[t];
    if (/^[a-z]+(?:[A-Z][a-z0-9]+)+$/.test(t) || /^[a-z]+(?:_[a-z0-9]+)+$/.test(t)) {
      return t
        .replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }
    return t;
  }

  function durationFriendly(item) {
    if (!item) return null;
    if (item.durationMonthsAdvertised || item.durationMonths) {
      const months = item.durationMonthsAdvertised || item.durationMonths;
      return `About ${months}+ months`;
    }
    if (item.durationEvidence) {
      const raw = String(item.durationEvidence);
      if (raw.length < 120) return raw;
    }
    return null;
  }

  function eligibilityFriendly(item) {
    const list = item?.eligibilityRestrictions || item?.restrictions || [];
    if (!Array.isArray(list) || !list.length) {
      if (item?.primaryNonActionableReason) {
        return humanizeToken(item.primaryNonActionableReason);
      }
      return null;
    }
    return list
      .map((r) => {
        if (typeof r === "string") return humanizeToken(r);
        return humanizeToken(r.label || r.code || r.reason || String(r));
      })
      .filter(Boolean)
      .slice(0, 2)
      .join("; ");
  }

  function matchSentence(item) {
    if (item?.matchSummary) return String(item.matchSummary).slice(0, 220);
    const skills = (item?.matchedSkills || item?.skillMatchEvidence || [])
      .map((s) => (typeof s === "string" ? s : s.skill || s.name))
      .filter(Boolean)
      .slice(0, 4);
    const group = presentationGroupLabel(item?.presentationGroup);
    const restriction = eligibilityFriendly(item);
    if (restriction && /restrict/i.test(group || "")) {
      return `Relevant project — ${restriction}`;
    }
    if (skills.length) return `Matches your skills: ${skills.join(", ")}.`;
    if (group) return group;
    if (item?.summary) return String(item.summary).slice(0, 180);
    return "Matches your search criteria.";
  }

  function sourceHostLabel(url, sourceName) {
    if (sourceName && !/native_connector|web_index|tavily/i.test(sourceName)) {
      return String(sourceName);
    }
    try {
      if (url) return new URL(url).hostname.replace(/^www\./, "");
    } catch {
      /* ignore */
    }
    return sourceName || "Listing";
  }

  function employerTechChips(item) {
    const fromEmployer = item?.employerRequiredSkills || item?.requiredSkills || [];
    if (Array.isArray(fromEmployer) && fromEmployer.length) {
      return fromEmployer
        .map((s) => (typeof s === "string" ? s : s.skill || s.name))
        .filter(Boolean)
        .slice(0, 8);
    }
    const evidence = item?.skillMatchEvidence || [];
    if (Array.isArray(evidence) && evidence.length) {
      return evidence
        .filter((s) => s && (s.inTitle || s.inDescription || s.source === "listing"))
        .map((s) => s.skill || s.name)
        .filter(Boolean)
        .slice(0, 8);
    }
    const matched = item?.matchedSkills || [];
    if (Array.isArray(matched) && matched.length) {
      return matched
        .map((s) => (typeof s === "string" ? s : s.skill || s.name))
        .filter(Boolean)
        .slice(0, 6);
    }
    return [];
  }

  function marketWorkSummary(ef) {
    if (!ef) return "";
    const rawMarket =
      ef.targetMarket && ef.targetMarket !== "any"
        ? ef.targetMarket
        : ef.marketRegion && ef.marketRegion !== "country"
          ? ef.marketRegion
          : null;
    const marketLabel = (() => {
      if (!rawMarket) return null;
      if (rawMarket === "europe") return "Europe";
      if (rawMarket === "eu") return "European Union";
      if (rawMarket === "dach") return "DACH";
      if (rawMarket === "germany") return "Germany";
      if (rawMarket === "worldwide") return "Worldwide";
      if (rawMarket === "remote_only") return "Remote-only boards";
      return String(rawMarket);
    })();
    const bits = [];
    if (rawMarket === "europe_india") bits.push("Europe listings + India-market remote contracts");
    else if (marketLabel) bits.push(`Advertised in ${marketLabel}`);
    if (ef.trustProfile === "india_remote_b2b_6m") bits.push("Working from India");
    if (ef.workArrangement && ef.workArrangement !== "any") {
      const wa =
        ef.workArrangement === "remote"
          ? "Remote"
          : ef.workArrangement === "hybrid"
            ? "Hybrid"
            : ef.workArrangement === "onsite"
              ? "On-site"
              : ef.workArrangement;
      bits.push(wa);
    }
    if (ef.minMonths != null && Number(ef.minMonths) > 1) {
      bits.push(`${Number(ef.minMonths)}+ months`);
    }
    return bits.join(" · ");
  }

  return {
    presentationGroupLabel,
    durationFriendly,
    eligibilityFriendly,
    humanizeToken,
    matchSentence,
    sourceHostLabel,
    employerTechChips,
    marketWorkSummary
  };
});
