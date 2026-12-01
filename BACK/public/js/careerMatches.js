"use strict";

const matching = { report: null, pending: false };
const matchNumber = new Intl.NumberFormat("sq-AL", { maximumFractionDigits: 2 });
const matchAssessments = {
    demonstrated: "Dëshmuar", partial: "Dëshmi e pjesshme", unverified: "Pa dëshmi në CV",
    mentioned: "Ka fjalë të përbashkëta", not_mentioned: "Pa fjalë të përbashkëta"
};
const matchRoles = { direct: "Lidhje e drejtpërdrejtë", related: "Aftësi të transferueshme", unrelated: "Lidhje e dobët" };
const matchFields = { title: "Titulli", category: "Kategoria", description: "Përshkrimi" };
const matchTerms = { nodejs: "Node.js", computerscience: "computer science", itsector: "IT", "customer-support": "customer support" };
const matchTerm = term => Object.hasOwn(matchTerms, term) ? matchTerms[term] : term;

function renderMatchProgress() {
    const ready = state.cvMeta?.reviewed;
    let message = "CV-ja e kontrolluar përdoret për të gjetur punët e rekomanduara.";
    let action = "Gjej përputhjet";
    if (!state.profile) {
        message = "Hyni në llogari për të gjetur punë sipas CV-së suaj.";
        action = "Hyr për të vazhduar";
    } else if (!ready) {
        message = state.cvMeta?.has_cv ? "Kontrolloni tekstin e CV-së përpara kërkimit." : "Ngarkoni dhe kontrolloni një CV për të nisur.";
        action = state.cvMeta?.has_cv ? "Kontrollo CV-në" : "Hap CV-në";
    }

    get("match-readiness").textContent = message;
    const submit = get("match-submit");
    submit.querySelector("span").textContent = matching.pending ? "Duke kërkuar…" : action;
    setBusy(submit, matching.pending);
}

function matchScore(id) {
    return matching.report?.matches.find(match => match.opening_id === id)?.score ?? null;
}

function describeRequirements(requirements, method) {
    if (!requirements.length) return "Shihni kërkesat te shpallja.";
    const positive = method === "gemini" ? "demonstrated" : "mentioned";
    const count = requirements.filter(requirement => requirement.assessment === positive).length;
    return method === "gemini"
        ? `${count} nga ${requirements.length} kërkesa të dëshmuara në CV`
        : `${count} nga ${requirements.length} kërkesa me fjalë të ngjashme në CV`;
}

function matchRequirementGroup(title, requirements) {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    const count = document.createElement("span");
    const list = document.createElement("ul");
    section.className = "match-requirement-group";
    heading.textContent = title;
    count.className = "tag";
    count.textContent = requirements.length;
    heading.append(count);
    const rows = requirements.map(requirement => {
        const item = document.createElement("li");
        item.textContent = requirement.label;
        return item;
    });
    list.append(...rows.slice(0, 2));
    section.append(heading, list);

    if (rows.length > 2) {
        const details = document.createElement("details");
        const toggle = document.createElement("summary");
        const extra = document.createElement("ul");
        toggle.textContent = `Shfaq edhe ${rows.length - 2}`;
        extra.append(...rows.slice(2));
        details.append(toggle, extra);
        section.append(details);
    }
    return section;
}

function matchFactor(title, earned, possible, note) {
    const row = document.createElement("li");
    const header = document.createElement("div");
    const name = document.createElement("strong");
    const metadata = document.createElement("p");
    header.className = "match-factor-heading";
    name.textContent = title;
    metadata.className = "match-factor-meta";
    metadata.textContent = note;
    header.append(name);
    if (possible !== undefined) {
        const points = document.createElement("span");
        points.className = "tag";
        points.textContent = `${matchNumber.format(earned)} nga ${matchNumber.format(possible)} pikë`;
        header.append(points);
    }
    row.append(header, metadata);
    return row;
}

function matchRequirement(requirement) {
    const importance = requirement.essential === null ? "" : requirement.essential ? "E domosdoshme" : "E dëshirueshme";
    const note = [importance, matchAssessments[requirement.assessment]].filter(Boolean).join(" · ");
    const row = matchFactor(requirement.label, requirement.earned_points, requirement.possible_points, note);
    const excerpts = [
        requirement.posting_quote && requirement.posting_quote !== requirement.label && `Nga shpallja “${requirement.posting_quote}”`,
        requirement.evidence && `Nga CV-ja “${requirement.evidence}”`,
        requirement.cv_terms?.length && `Fjalë nga CV-ja · ${requirement.cv_terms.map(matchTerm).join(", ")}`
    ];
    for (const text of excerpts.filter(Boolean)) {
        const quote = document.createElement("p");
        quote.className = "match-factor-evidence";
        quote.textContent = text;
        row.append(quote);
    }
    return row;
}

function matchKeywordField(field, earned, possible) {
    const coverage = matchNumber.format(field.coverage * 100);
    const weight = matchNumber.format(field.matched_weight);
    const total = matchNumber.format(field.total_weight);
    const denominator = matchNumber.format(field.denominator);
    const limit = field.denominator < field.total_weight ? ` · Kufiri i përdorur ${denominator}` : "";
    const note = field.weight
        ? `${coverage}% mbulim · Pesha e fjalëve të përbashkëta ${weight} nga ${total}${limit}`
        : "Pa fjalë kyçe për vlerësim";
    const row = matchFactor(matchFields[field.field], earned, possible, note);
    if (!field.terms.length) return row;

    const details = document.createElement("details");
    const heading = document.createElement("summary");
    const list = document.createElement("ul");
    details.className = "match-factor-terms";
    heading.textContent = `Fjalët e përbashkëta dhe pesha (${field.terms.length})`;
    for (const term of field.terms) {
        const item = document.createElement("li");
        const openingWord = matchTerm(term.opening_term);
        const cvWord = matchTerm(term.cv_term);
        const label = openingWord === cvWord ? openingWord : `${openingWord} (${cvWord} në CV)`;
        item.textContent = `${label} · ${matchNumber.format(term.weight)}`;
        list.append(item);
    }
    details.append(heading, list);
    row.append(details);
    return row;
}

function showMatchBreakdown(match, method, job) {
    const dialog = get("match-score-dialog");
    const isGemini = method === "gemini";
    const breakdown = match.score_breakdown;
    get("match-score-title").textContent = match.title;
    get("match-score-method").textContent = isGemini ? "Përputhje me CV-në" : "Përputhje e përafërt";
    get("match-score-total").textContent = `${match.score}%`;
    get("match-score-summary").textContent = match.summary;
    get("match-score-summary").hidden = !match.summary;
    get("match-score-gemini").hidden = !isGemini;
    get("match-score-keywords").hidden = isGemini;
    get("match-score-calculation").open = false;
    get("match-requirements-count").textContent = describeRequirements(match.requirements, method);
    const groups = isGemini ? [
        ["Dëshmuar në CV", "demonstrated"],
        ["Dëshmuar pjesërisht", "partial"],
        ["Për t’u kontrolluar", "unverified"]
    ] : [
        ["Përmenden në CV", "mentioned"],
        ["Për t’u kontrolluar", "not_mentioned"]
    ];
    get("match-requirement-groups").replaceChildren(...groups.flatMap(([label, assessment]) => {
        const requirements = match.requirements.filter(requirement => requirement.assessment === assessment);
        return requirements.length ? [matchRequirementGroup(label, requirements)] : [];
    }));
    get("match-score-requirements").replaceChildren(...match.requirements.map(matchRequirement));
    get("match-score-opening").onclick = () => {
        dialog.close();
        void showDetail(job);
    };

    if (isGemini) {
        const earned = matchNumber.format(breakdown.earned_points);
        const possible = matchNumber.format(breakdown.possible_points);
        const multiplier = matchNumber.format(breakdown.role_multiplier);
        get("match-score-formula").textContent = `${earned} ÷ ${possible} × ${multiplier} × 100`;
        get("match-score-role").textContent = `${matchRoles[match.role_fit]} · Faktori i rolit ${multiplier}×`;
    } else {
        const points = breakdown.fields.map(field => {
            const possible = breakdown.available_weight ? 100 * field.weight / breakdown.available_weight : 0;
            return { field, possible, earned: breakdown.role_match ? field.coverage * possible : 0 };
        });
        get("match-score-formula").textContent = `${points.map(({ earned }) => matchNumber.format(earned)).join(" + ")} pikë`;
        get("match-score-fields").replaceChildren(...points.map(({ field, earned, possible }) => matchKeywordField(field, earned, possible)));
    }

    dialog.showModal();
    get("match-score-title").focus({ preventScroll: true });
    dialog.scrollTop = 0;
}

function matchCard(match, method) {
    const job = state.jobs.find(opening => opening.id === match.opening_id) ||
        { id: match.opening_id, title: match.title, category: match.category };
    const card = document.createElement("article");
    const header = document.createElement("header");
    const heading = document.createElement("div");
    const name = document.createElement("h3");
    const category = document.createElement("p");
    const scoreButton = document.createElement("button");
    const score = document.createElement("strong");
    const scoreAction = document.createElement("span");
    const counts = document.createElement("p");
    card.className = "match-result";
    name.textContent = job.title;
    category.className = "job-source";
    category.textContent = job.category;
    scoreButton.className = "match-score match-score-trigger";
    scoreButton.type = "button";
    scoreButton.setAttribute("aria-haspopup", "dialog");
    scoreButton.setAttribute("aria-label", `${match.score}% përputhje për ${job.title}. Shiko përputhjen`);
    scoreButton.addEventListener("click", () => showMatchBreakdown(match, method, job));
    score.textContent = `${match.score}%`;
    scoreAction.textContent = "Shiko përputhjen";
    scoreButton.append(score, scoreAction);
    counts.className = "match-requirements-count";
    counts.textContent = describeRequirements(match.requirements, method);
    heading.append(name, category);
    header.append(heading, scoreButton);
    card.append(header, counts);

    const actions = document.createElement("div");
    actions.className = "inline-actions";
    for (const [label, action] of [
        ["Shiko shpalljen", () => void showDetail(job)],
        ["Përgatit aplikimin", () => prepareOpening(job.id, job.title)]
    ]) {
        const button = document.createElement("button");
        button.className = "button button-outline";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", action);
        actions.append(button);
    }
    card.append(actions);
    return card;
}

function renderMatchResults() {
    const panel = get("match-results");
    const report = matching.report;
    get("download-matches").hidden = !report?.matches.length;
    const estimate = report?.method === "keywords" ? " · Përputhje të përafërta" : "";
    status(get("match-details"), report?.matches.length ? `${report.scanned} shpallje të kontrolluara${estimate}` : "");

    if (!report) {
        panel.replaceChildren(emptyState("Ende s’ka rezultate", "Nisni kërkimin për të parë punët më të përshtatshme këtu."));
    } else if (report.matches.length) {
        panel.replaceChildren(...report.matches.map(match => matchCard(match, report.method)));
    } else if (!report.scanned) {
        panel.replaceChildren(emptyState("Ende s’ka shpallje aktive", "Provoni përsëri kur të publikohen vende të reja pune."));
    } else {
        panel.replaceChildren(emptyState("Nuk u gjetën përputhje", `U kontrolluan ${report.scanned} shpallje. Shtoni titujt e punëve dhe aftësitë tuaja te teksti i CV-së.`));
    }
}

function clearMatchResults() {
    matching.report = null;
    get("match-score-dialog").close();
    get("match-score-summary").textContent = "";
    get("match-requirements-count").textContent = "";
    get("match-requirement-groups").replaceChildren();
    get("match-score-requirements").replaceChildren();
    get("match-score-fields").replaceChildren();
    renderMatchResults();
    renderJobs();
    renderSaved();
    status(get("match-status"));
}

async function runMatching(event) {
    event.preventDefault();
    if (matching.pending) return;
    if (!state.profile) {
        openAuth("login");
        return;
    }
    if (!state.cvMeta?.reviewed) {
        window.location.hash = "profili";
        return;
    }

    const token = state.token;
    const revision = state.cvRevision;
    matching.pending = true;
    renderMatchProgress();
    status(get("match-status"), "Po kontrollojmë të gjitha shpalljet aktive…");

    try {
        const report = await api("/openings/matches", { method: "POST", body: {}, authenticated: true });
        if (token !== state.token || revision !== state.cvRevision) return;
        matching.report = report;
        renderMatchResults();
        renderJobs();
        renderSaved();
        const message = report.matches.length ? "Përputhjet janë gati." : "Kërkimi përfundoi.";
        status(get("match-status"), message, "success");
        if (report.matches.length && state.view === "matches") get("match-results-title").focus();
    } catch (error) {
        if (token !== state.token || revision !== state.cvRevision) return;
        if (error.status === 409) void refreshCv();
        status(get("match-status"), error.status === 409 ? "Kontrolloni dhe ruani tekstin e CV-së përpara kërkimit."
            : "Nuk u lexuan shpalljet ose CV-ja. Kontrolloni lidhjen dhe provoni përsëri.", "error");
    } finally {
        matching.pending = false;
        renderMatchProgress();
    }
}

function bindMatching() {
    get("match-form").addEventListener("submit", runMatching);
    get("download-matches").addEventListener("click", () => {
        const { matches, method } = matching.report;
        const heading = method === "gemini" ? "Vlerësim me Gemini" : "Vlerësim sipas fjalëve kyçe";
        const lines = matches.map(match => {
            const requirements = match.requirements.map(item => `• ${matchAssessments[item.assessment]} — ${item.label}${item.evidence ? ` — ${item.evidence}` : ""}`);
            return [match.title, `${match.score}% përputhje`, describeRequirements(match.requirements, method), match.summary, ...requirements].filter(Boolean).join("\n");
        });
        downloadText([heading, ...lines].join("\n\n"), "perputhjet-me-cv.txt");
    });
    renderMatchResults();
    renderMatchProgress();
}
