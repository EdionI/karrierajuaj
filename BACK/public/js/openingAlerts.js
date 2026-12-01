"use strict";

const openingFilterFields = {
    category: "category-filter",
    location: "location-filter",
    contract_type: "contract-filter",
    work_mode: "work-mode-filter"
};
let openingAlertRequest = 0;
let previousUnread = 0;

function openingCriteria() {
    const criteria = { query_text: state.query };
    for (const [field, id] of Object.entries(openingFilterFields)) criteria[field] = get(id).value.trim();
    return criteria;
}

function jobFacts(job) {
    return [job.location, OpeningSearch.contractTypes[job.contract_type], OpeningSearch.workModes[job.work_mode]].filter(Boolean).join(" · ");
}

function renderOpeningSearchAccess() {
    const signedIn = Boolean(state.profile);
    get("alerts-gate").hidden = signedIn;
    get("alerts-panels").hidden = !signedIn;
    if (signedIn) return;
    openingAlertRequest += 1;
    previousUnread = 0;
    get("alert-count").hidden = true;
    get("saved-search-list").replaceChildren();
    get("job-alert-list").replaceChildren();
}

function panelMessage(container, message) {
    const body = document.createElement("p");
    body.textContent = message;
    container.replaceChildren(body);
}

function alertRow(title, description) {
    const row = document.createElement("article");
    const copy = document.createElement("div");
    const heading = document.createElement("h3");
    const note = document.createElement("p");
    row.className = "alert-row";
    copy.className = "alert-copy";
    heading.textContent = title;
    note.textContent = description;
    copy.append(heading, note);
    row.append(copy);
    return row;
}

function alertButton(label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-outline";
    button.textContent = label;
    button.addEventListener("click", action);
    return button;
}

function applyOpeningSearch(search) {
    const category = get("category-filter");
    if (search.category && ![...category.options].some(option => option.value === search.category)) {
        category.add(new Option(search.category, search.category));
    }
    for (const [field, id] of Object.entries(openingFilterFields)) get(id).value = search[field];
    searchFor(search.query_text);
    void loadJobs();
}

async function refreshSavedSearches() {
    if (!state.profile) return;
    const token = state.token;
    const list = get("saved-search-list");
    try {
        const searches = await api("/saved-searches", { authenticated: true });
        if (token !== state.token) return;
        if (!searches.length) {
            panelMessage(list, "Ruani një kërkim nga katalogu për të marrë njoftime.");
            return;
        }
        list.replaceChildren(...searches.map(search => {
            const details = [search.category, jobFacts(search)].filter(Boolean).join(" · ");
            const row = alertRow(search.query_text || "Kërkim i ruajtur", details || "Të gjitha shpalljet");
            row.append(alertButton("Shiko", () => applyOpeningSearch(search)));
            row.append(alertButton("Hiqe", async event => {
                const button = event.currentTarget;
                button.disabled = true;
                try {
                    await api(`/saved-searches/${search.id}`, { method: "DELETE", authenticated: true });
                    if (token === state.token) await refreshSavedSearches();
                } catch {
                    if (token === state.token) toast("Kërkimi nuk u hoq. Provoni përsëri.", "error");
                } finally {
                    button.disabled = false;
                }
            }));
            return row;
        }));
    } catch {
        if (token === state.token) panelMessage(list, "Kërkimet nuk u ngarkuan. Provoni ta rihapni këtë faqe.");
    }
}

async function refreshOpeningAlerts(notify = false) {
    if (!state.profile) return;
    const token = state.token;
    const request = ++openingAlertRequest;
    const list = get("job-alert-list");
    try {
        const { alerts, unread } = await api("/job-alerts", { authenticated: true });
        if (token !== state.token || request !== openingAlertRequest) return;
        const badge = get("alert-count");
        badge.textContent = String(unread);
        badge.hidden = unread === 0;
        if (notify && unread > previousUnread) toast("Keni njoftime për shpallje të reja.");
        previousUnread = unread;
        if (!alerts.length) {
            panelMessage(list, "Njoftimet për shpalljet e reja do të shfaqen këtu.");
            return;
        }
        list.replaceChildren(...alerts.map(alert => {
            const details = [alert.read_at ? "" : "E re", alert.source, alert.location].filter(Boolean).join(" · ");
            const row = alertRow(alert.title, details);
            if (!alert.read_at) row.dataset.unread = "";
            row.append(alertButton("Hap shpalljen", async () => {
                void showDetail(alert);
                if (alert.read_at) return;
                try {
                    await api(`/job-alerts/${alert.opening_id}/read`, { method: "PUT", authenticated: true });
                    if (token === state.token) await refreshOpeningAlerts();
                } catch {
                    if (token === state.token) toast("Njoftimi nuk u shënua si i lexuar.", "error");
                }
            }));
            return row;
        }));
    } catch {
        if (token === state.token && request === openingAlertRequest && !notify) {
            panelMessage(list, "Njoftimet nuk u ngarkuan. Provoni ta rihapni këtë faqe.");
        }
    }
}

async function saveOpeningSearch(criteria) {
    if (!state.profile) {
        openAuth("login", () => void saveOpeningSearch(criteria));
        return;
    }
    const token = state.token;
    const button = get("save-search");
    setBusy(button, true);
    try {
        await api("/saved-searches", { method: "POST", body: criteria, authenticated: true });
        if (token !== state.token) return;
        toast("Kërkimi u ruajt. Njoftimet shfaqen te Njoftimet.");
        if (state.view === "alerts") await refreshSavedSearches();
    } catch {
        if (token === state.token) toast("Kërkimi nuk u ruajt. Provoni përsëri.", "error");
    } finally {
        setBusy(button, false);
    }
}

function bindOpeningAlerts() {
    for (const [id, labels] of [["contract-filter", OpeningSearch.contractTypes], ["work-mode-filter", OpeningSearch.workModes]]) {
        for (const [value, label] of Object.entries(labels)) get(id).add(new Option(label, value));
    }
    get("save-search").addEventListener("click", () => void saveOpeningSearch(openingCriteria()));
    setInterval(() => {
        if (!document.hidden) void refreshOpeningAlerts(true);
    }, 45_000);
}
