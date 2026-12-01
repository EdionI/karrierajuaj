"use strict";

(() => {
    const contractTypes = Object.freeze({
        full_time: "Orar i plotë",
        part_time: "Orar i pjesshëm",
        permanent: "Kohë e pacaktuar",
        fixed_term: "Kohë e caktuar",
        internship: "Praktikë",
        freelance: "Freelance"
    });
    const workModes = Object.freeze({ onsite: "Në vendin e punës", hybrid: "Hibrid", remote: "Në distancë" });

    const normalize = (value = "") => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

    function matchesOpening(opening, criteria) {
        if (criteria.category && normalize(opening.category) !== normalize(criteria.category)) return false;
        if (criteria.location && !normalize(opening.location ?? "").includes(normalize(criteria.location))) return false;
        if (criteria.contract_type && opening.contract_type !== criteria.contract_type) return false;
        if (criteria.work_mode && opening.work_mode !== criteria.work_mode) return false;
        if (!criteria.query_text) return true;

        const text = normalize([opening.title, opening.category, opening.source, opening.location, opening.description].join(" "));
        return normalize(criteria.query_text).split(/\s+/).filter(Boolean).every(term => text.includes(term));
    }

    const filters = { contractTypes, workModes, matchesOpening };
    if (typeof module === "object" && module.exports) module.exports = filters;
    else globalThis.OpeningSearch = filters;
})();
