"use strict";

const get = id => document.getElementById(id);
const views = [...document.querySelectorAll("[data-view]")];
const sessionKey = "karriera-juaj-token";
const pageSize = 8;
const months = ["janar", "shkurt", "mars", "prill", "maj", "qershor", "korrik", "gusht", "shtator", "tetor", "nëntor", "dhjetor"];
const numberFormatter = new Intl.NumberFormat("sq", { maximumFractionDigits: 1 });
const state = {
    view: "home",
    token: sessionStorage.getItem(sessionKey),
    profile: null,
    jobs: [],
    jobsStatus: "loading",
    saved: [],
    savedStatus: "loading",
    pendingSaves: new Set(),
    query: "",
    visible: pageSize,
    detail: null,
    cvBusy: false,
    cvRevision: 0,
    cvMeta: null,
    cvReviewVersion: null,
    authMode: "login",
    afterAuth: null,
    toastTimer: null
};

class RequestError extends Error {
    constructor(status) {
        super(`Request failed (${status})`);
        this.status = status;
    }
}

async function api(path, { method = "GET", body, authenticated = false, raw = false } = {}) {
    const token = authenticated ? state.token : null;
    if (authenticated && !token) throw new RequestError(401);

    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
        body = JSON.stringify(body);
    }

    const response = await fetch(`/api${path}`, { method, headers, body });
    if (!response.ok) {
        if (authenticated && response.status === 401 && token === state.token) {
            clearSession();
            toast("Sesioni përfundoi. Hyni përsëri.", "error");
        }
        throw new RequestError(response.status);
    }
    if (raw) return response;
    if (response.status !== 204) return response.json();
}

function status(target, message = "", kind = "") {
    target.textContent = message;
    target.dataset.kind = kind;
    target.hidden = !message;
}

function toast(message, kind = "success") {
    clearTimeout(state.toastTimer);
    status(get("toast"), message, kind);
    state.toastTimer = setTimeout(() => status(get("toast")), 3800);
}

function setBusy(target, busy) {
    target.disabled = busy;
    target.setAttribute("aria-busy", String(busy));
}

function emptyState(title, message, label, action) {
    const panel = document.createElement("div");
    const heading = document.createElement("h3");
    const description = document.createElement("p");
    panel.className = "empty-state";
    heading.textContent = title;
    description.textContent = message;
    panel.append(heading, description);

    if (action) {
        const button = document.createElement("button");
        button.className = "button button-outline";
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", action);
        panel.append(button);
    }
    return panel;
}

function normalize(value = "") {
    return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function setView() {
    const hash = window.location.hash;
    state.view = ({ "#te-ruajturat": "saved", "#njoftimet": "alerts", "#perputhjet": "matches", "#asistenti": "assistant", "#profili": "profile" })[hash] || "home";
    for (const view of views) view.hidden = view.dataset.view !== state.view;
    for (const link of document.querySelectorAll("[data-nav]")) {
        if (link.dataset.nav === state.view) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    }

    if (state.view === "saved") renderSaved();
    if (state.view === "alerts") {
        void refreshSavedSearches();
        void refreshOpeningAlerts();
    }
    if (state.view === "matches") renderMatchProgress();
    if (["profile", "matches"].includes(state.view) && state.profile) void refreshCv();

    if (hash === "#shpalljet") {
        get("shpalljet").scrollIntoView();
    } else if (state.view !== "home" || hash === "#ballina") {
        window.scrollTo({ top: 0, behavior: "instant" });
        const heading = { saved: "saved-title", alerts: "alerts-title", matches: "matching-title", assistant: "assistant-title", profile: "profile-title" }[state.view];
        if (heading) get(heading).focus({ preventScroll: true });
    }
}

function goToListings() {
    if (window.location.hash === "#shpalljet") get("shpalljet").scrollIntoView();
    else window.location.hash = "shpalljet";
}

function searchFor(query) {
    state.query = query.trim();
    state.visible = pageSize;
    get("search-input").value = query;
    renderJobs();
    goToListings();
}

function jobTheme(category) {
    const label = normalize(category);
    if (/teknolog|software|informatik|tech/.test(label)) return ["lavender", "code"];
    if (/shit|financ|bank|biznes|sales/.test(label)) return ["sand", "trend"];
    if (/administr|menaxh|sherbim/.test(label)) return ["blue", "layers"];
    return ["green", "briefcase"];
}

function isSaved(id) {
    return state.saved.some(job => job.opening_id === id);
}

function updateBookmarks() {
    for (const button of document.querySelectorAll("[data-bookmark-id]")) {
        const id = Number(button.dataset.bookmarkId);
        const saved = isSaved(id);
        const label = saved ? "Hiqe nga të ruajturat" : "Ruaje shpalljen";
        button.setAttribute("aria-pressed", String(saved));
        button.setAttribute("aria-label", label);
        button.title = label;
        button.disabled = state.pendingSaves.has(id) || Boolean(state.profile && state.savedStatus === "loading");
        if (button.id === "detail-save") button.querySelector("span").textContent = saved ? "E ruajtur" : "Ruaje";
    }

    const count = get("saved-count");
    count.textContent = state.saved.length;
    count.hidden = state.saved.length === 0;
}

function jobCard(job) {
    const card = get("job-card-template").content.firstElementChild.cloneNode(true);
    const id = job.opening_id ?? job.id;
    const [theme, icon] = jobTheme(job.category);
    card.querySelector(".job-icon").dataset.theme = theme;
    card.querySelector(".job-icon use").setAttribute("href", `#i-${icon}`);
    card.querySelector(".job-source").textContent = job.source;
    card.querySelector(".tag").textContent = job.category;
    const facts = card.querySelector(".job-facts");
    facts.textContent = jobFacts(job);
    facts.hidden = !facts.textContent;
    const score = matchScore(id);
    if (score !== null) {
        const scoreTag = card.querySelector(".match-score");
        scoreTag.textContent = `${score}% përputhje`;
        scoreTag.hidden = false;
    }

    const title = card.querySelector(".job-title");
    title.textContent = job.title;
    title.addEventListener("click", () => void showDetail(job));
    if (job.description) {
        const preview = card.querySelector(".job-preview");
        preview.textContent = job.description.replace(/\s+/g, " ").slice(0, 230);
        preview.hidden = false;
    }
    const date = new Date(job.created_at);
    if (job.created_at && Number.isFinite(date.getTime())) {
        const dateTag = card.querySelector(".job-date");
        dateTag.querySelector("span").textContent = `Shtuar më ${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
        dateTag.hidden = false;
    }

    const bookmark = card.querySelector(".bookmark-button");
    bookmark.dataset.bookmarkId = id;
    bookmark.addEventListener("click", () => void toggleSaved(job));
    return card;
}

function renderJobs() {
    const list = get("job-list");
    const count = get("results-count");
    const more = get("more-jobs");
    list.setAttribute("aria-busy", String(state.jobsStatus === "loading"));
    if (state.jobsStatus === "loading") return;

    if (state.jobsStatus === "error") {
        count.textContent = "Shpalljet nuk u ngarkuan.";
        more.hidden = true;
        list.replaceChildren(emptyState("Diçka nuk shkoi siç duhet", "Provoni t’i ngarkoni shpalljet përsëri.", "Provo përsëri", loadJobs));
        return;
    }

    const criteria = openingCriteria();
    const hasFilters = Object.values(criteria).some(Boolean);
    const sort = get("sort-filter").value;
    const matches = state.jobs.filter(job => OpeningSearch.matchesOpening(job, criteria));
    if (sort === "oldest") matches.reverse();
    if (sort === "title") matches.sort((a, b) => a.title.localeCompare(b.title, "sq"));
    if (sort === "match") matches.sort((a, b) => (matchScore(b.id) ?? -1) - (matchScore(a.id) ?? -1));

    const label = matches.length === 1 ? "1 shpallje" : `${numberFormatter.format(matches.length)} shpallje`;
    count.textContent = state.query ? `${label} për “${state.query}”` : `${label}${hasFilters ? " me këta filtra" : " aktive"}`;
    more.hidden = matches.length <= state.visible;

    if (!matches.length) {
        const panel = hasFilters
            ? emptyState("Asnjë rezultat", "Provoni një fjalë tjetër ose hiqni filtrat.", "Pastro filtrat", () => {
                for (const id of Object.values(openingFilterFields)) get(id).value = "";
                searchFor("");
            })
            : emptyState("S’ka shpallje aktive", "Mundësitë e reja do të shfaqen këtu.");
        list.replaceChildren(panel);
        return;
    }

    list.replaceChildren(...matches.slice(0, state.visible).map(jobCard));
    updateBookmarks();
}

function setOpeningOptions() {
    const categories = new Map();
    const previousOpening = get("assistant-opening").value;
    for (const job of state.jobs) categories.set(job.category, (categories.get(job.category) || 0) + 1);

    const categorySelect = get("category-filter");
    const selectedCategory = categorySelect.value;
    const assistantSelect = get("assistant-opening");
    categorySelect.length = 1;
    assistantSelect.length = 1;
    assistantSelect.options[0].textContent = state.jobs.length ? "Zgjidhni një shpallje" : "Nuk ka shpallje aktive";
    assistantSelect.disabled = state.jobs.length === 0;
    get("assistant-submit").disabled = state.jobs.length === 0;

    for (const name of [...categories.keys()].sort((a, b) => a.localeCompare(b, "sq"))) {
        categorySelect.add(new Option(name, name));
    }
    if (selectedCategory && !categories.has(selectedCategory)) categorySelect.add(new Option(selectedCategory, selectedCategory));
    categorySelect.value = selectedCategory;
    for (const job of state.jobs) assistantSelect.add(new Option(job.title, job.id));
    if ([...assistantSelect.options].some(option => option.value === previousOpening)) assistantSelect.value = previousOpening;

    const shortcuts = get("category-shortcuts");
    shortcuts.replaceChildren();
    for (const [name, count] of [...categories].sort((a, b) => b[1] - a[1]).slice(0, 4)) {
        const button = document.createElement("button");
        const label = document.createElement("span");
        const total = document.createElement("span");
        button.type = "button";
        button.className = "category-shortcut";
        label.textContent = name;
        total.textContent = count;
        button.append(label, total);
        button.addEventListener("click", () => {
            categorySelect.value = name;
            searchFor("");
        });
        shortcuts.append(button);
    }
    get("category-card").hidden = categories.size === 0;
}

async function loadJobs() {
    state.jobsStatus = "loading";
    get("results-count").textContent = "Duke ngarkuar shpalljet…";
    renderJobs();
    try {
        state.jobs = await api("/openings");
        state.jobsStatus = "ready";
        setOpeningOptions();
    } catch {
        state.jobsStatus = "error";
        get("assistant-opening").options[0].textContent = "Shpalljet nuk u ngarkuan";
    }
    renderJobs();
}

function renderSaved() {
    const list = get("saved-list");
    let content;
    if (!state.token) {
        content = emptyState("Ruani shpalljet që ju interesojnë", "Hyni në llogari për t’i gjetur përsëri këtu.", "Hyr në llogari", () => openAuth("login"));
    } else if (state.savedStatus === "loading") {
        content = emptyState("Duke ngarkuar…", "Po marrim shpalljet tuaja të ruajtura.");
    } else if (state.savedStatus === "error") {
        content = emptyState("Shpalljet nuk u ngarkuan", "Provoni përsëri.", "Provo përsëri", refreshSaved);
    } else if (!state.saved.length) {
        content = emptyState("S’keni shpallje të ruajtura", "Përdorni ikonën e ruajtjes pranë një shpalljeje.", "Shfleto shpalljet", goToListings);
    }
    if (content) list.replaceChildren(content);
    else list.replaceChildren(...state.saved.map(jobCard));
    updateBookmarks();
}

async function refreshSaved() {
    const token = state.token;
    state.savedStatus = "loading";
    renderSaved();

    try {
        const jobs = await api("/saved-jobs", { authenticated: true });
        if (token !== state.token) return;
        state.saved = jobs;
        state.savedStatus = "ready";
    } catch {
        if (token !== state.token) return;
        state.savedStatus = "error";
    }
    renderSaved();
}

async function toggleSaved(job) {
    if (!state.profile) {
        openAuth("login", () => void toggleSaved(job));
        return;
    }

    const id = job.opening_id ?? job.id;
    const token = state.token;
    if (state.pendingSaves.has(id)) return;
    const wasSaved = isSaved(id);
    state.pendingSaves.add(id);
    updateBookmarks();

    try {
        if (wasSaved) {
            await api(`/saved-jobs/${id}`, { method: "DELETE", authenticated: true });
            if (token !== state.token) return;
            state.saved = state.saved.filter(saved => saved.opening_id !== id);
        } else {
            const saved = await api("/saved-jobs", { method: "POST", body: { opening_id: id }, authenticated: true });
            if (token !== state.token) return;
            state.saved.unshift({ ...job, ...saved });
        }
        state.savedStatus = "ready";
        toast(wasSaved ? "Shpallja u hoq nga të ruajturat." : "Shpallja u ruajt.");
    } catch (error) {
        if (token !== state.token) return;
        if (error.status === 409 || (wasSaved && error.status === 404)) {
            await refreshSaved();
        } else {
            toast("Ruajtja dështoi. Provoni përsëri.", "error");
        }
    } finally {
        if (token === state.token) {
            state.pendingSaves.delete(id);
            renderSaved();
        }
    }
}

function renderDetail(job, message = "") {
    get("detail-title").textContent = job.title;
    get("detail-source").textContent = job.source;
    get("detail-category").textContent = job.category;
    get("detail-category").hidden = !job.category;
    get("detail-facts").textContent = jobFacts(job);
    get("detail-facts").hidden = !get("detail-facts").textContent;
    get("detail-description").textContent = message || job.description || "Përshkrimi nuk është i disponueshëm.";
    get("detail-description").scrollTop = 0;
    get("detail-save").dataset.bookmarkId = job.opening_id ?? job.id;

    const link = get("detail-link");
    link.hidden = true;
    link.removeAttribute("href");
    try {
        const url = new URL(job.link);
        if (["http:", "https:"].includes(url.protocol)) {
            link.href = url.href;
            link.hidden = false;
        }
    } catch {
        link.hidden = true;
    }
    updateBookmarks();
}

async function showDetail(job) {
    const id = job.opening_id ?? job.id;
    const detail = { id, job };
    state.detail = detail;
    const dialog = get("job-dialog");
    get("detail-assistant").hidden = !state.jobs.some(opening => opening.id === id);
    renderDetail(job, job.description ? "" : "Duke ngarkuar përshkrimin…");
    if (!dialog.open) dialog.showModal();

    try {
        const opening = await api(`/openings/${id}`);
        if (state.detail !== detail || !dialog.open) return;
        detail.job = opening;
        get("detail-assistant").hidden = false;
        if (![...get("assistant-opening").options].some(option => Number(option.value) === id)) {
            get("assistant-opening").add(new Option(opening.title, id));
            get("assistant-opening").disabled = false;
            get("assistant-submit").disabled = false;
        }
        renderDetail(opening);
    } catch (error) {
        if (state.detail !== detail || !dialog.open) return;
        if (error.status === 404) get("detail-assistant").hidden = true;
        renderDetail(job, error.status === 404 ? "Kjo shpallje nuk është më aktive." : job.description || "Përshkrimi nuk u ngarkua. Provoni përsëri.");
    }
}

function setAuthMode(mode) {
    state.authMode = mode;
    const isRegister = mode === "register";
    const form = get("auth-form");
    get("auth-title").textContent = isRegister ? "Krijo llogari" : "Hyr në llogari";
    get("auth-name-label").hidden = !isRegister;
    form.elements.name.required = isRegister;
    form.elements.password.autocomplete = isRegister ? "new-password" : "current-password";
    form.elements.password.minLength = isRegister ? 8 : 1;
    get("auth-submit").textContent = isRegister ? "Regjistrohu" : "Hyr";
    get("auth-switch-label").textContent = isRegister ? "Keni tashmë llogari?" : "Nuk keni llogari?";
    get("auth-switch").textContent = isRegister ? "Hyr" : "Regjistrohu";
    status(get("auth-status"));
}

function openAuth(mode, afterAuth = null) {
    get("auth-form").reset();
    setAuthMode(mode);
    state.afterAuth = afterAuth;
    const dialog = get("auth-dialog");
    if (!dialog.open) dialog.showModal();
    get("auth-form").elements[mode === "register" ? "name" : "email"].focus();
}

function renderAccount() {
    const profile = state.profile;
    get("header-login").hidden = Boolean(profile);
    get("header-register").hidden = Boolean(profile);
    get("header-account").hidden = !profile;
    get("profile-gate").hidden = Boolean(profile);
    get("profile-panels").hidden = !profile;
    get("profile-name").value = profile?.name ?? "";
    get("profile-email").value = profile?.email ?? "";
    renderSaved();
    renderMatchProgress();
    renderOpeningSearchAccess();
}

function clearAssistant() {
    get("assistant-result").replaceChildren();
    get("assistant-result").hidden = true;
    get("assistant-empty").hidden = false;
    get("copy-result").hidden = true;
    get("download-draft").hidden = true;
    get("letter-draft-label").hidden = true;
    get("letter-draft").value = "";
    get("assistant-review-link").hidden = true;
    status(get("assistant-status"));
}

function clearSession() {
    state.token = null;
    state.profile = null;
    state.saved = [];
    state.savedStatus = "loading";
    state.pendingSaves.clear();
    state.cvRevision += 1;
    sessionStorage.removeItem(sessionKey);
    get("cv-form").reset();
    setCvMeta();
    clearCvReview();
    clearMatchResults();
    status(get("cv-status"));
    status(get("profile-status"));
    get("assistant-background").value = "";
    clearAssistant();
    renderAccount();
}

async function loadSession() {
    const token = state.token;
    if (!token) {
        renderAccount();
        return;
    }
    try {
        const profile = await api("/users/me", { authenticated: true });
        if (token !== state.token) return;
        state.profile = profile;
        renderAccount();
        if (state.view === "alerts") void refreshSavedSearches();
        void refreshOpeningAlerts();
        await refreshSaved();
        void refreshCv();
    } catch (error) {
        if (token !== state.token) return;
        if (error.status === 404) clearSession();
        else toast("Profili nuk u ngarkua. Provoni të hyni përsëri.", "error");
    }
}

async function submitAuth(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = get("auth-submit");
    const switchButton = get("auth-switch");
    const { name, email, password } = Object.fromEntries(new FormData(form));
    const mode = state.authMode;
    let created = false;
    if (new TextEncoder().encode(password).length > 72) {
        status(get("auth-status"), "Fjalëkalimi duhet të ketë deri në 72 bajte.", "error");
        return;
    }

    setBusy(button, true);
    switchButton.disabled = true;
    status(get("auth-status"), "Ju lutemi prisni…");

    try {
        if (mode === "register") {
            await api("/auth/register", { method: "POST", body: { name, email, password } });
            created = true;
        }
        const { token } = await api("/auth/login", { method: "POST", body: { email, password } });
        state.token = token;
        sessionStorage.setItem(sessionKey, token);
        await loadSession();
        if (!state.profile) throw new Error("Profile unavailable");
        const afterAuth = state.afterAuth;
        state.afterAuth = null;
        get("auth-dialog").close();
        form.reset();
        toast(created ? "Llogaria u krijua. Mirë se vini!" : "Mirë se u kthyet!");
        afterAuth?.();
    } catch (error) {
        let message = "Nuk u lidhëm dot. Provoni përsëri.";
        if (created) {
            setAuthMode("login");
            form.elements.password.value = "";
            message = "Llogaria u krijua. Hyni për të vazhduar.";
        } else if (error.status === 409) message = "Ky email është i regjistruar.";
        else if (error.status === 401) message = "Emaili ose fjalëkalimi është i pasaktë.";
        else if (error.status === 400) message = "Kontrolloni fushat dhe provoni përsëri.";
        status(get("auth-status"), message, "error");
    } finally {
        setBusy(button, false);
        switchButton.disabled = false;
    }
}

async function updateProfile(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type='submit']");
    const token = state.token;
    setBusy(button, true);
    status(get("profile-status"));
    try {
        const { name } = await api("/users/me/info", { method: "PUT", body: { name: form.elements.name.value }, authenticated: true });
        if (token !== state.token) return;
        state.profile.name = name;
        get("profile-name").value = name;
        status(get("profile-status"), "Ndryshimet u ruajtën.", "success");
    } catch {
        if (token === state.token) status(get("profile-status"), "Emri nuk u ruajt. Provoni përsëri.", "error");
    } finally {
        setBusy(button, false);
    }
}

function setCvMeta(cv, unavailable = false) {
    state.cvMeta = cv || null;
    const label = get("cv-meta").lastElementChild;
    get("cv-actions").hidden = !cv?.has_cv;
    if (cv?.has_cv) {
        const size = cv.bytes >= 1024 * 1024
            ? `${numberFormatter.format(cv.bytes / (1024 * 1024))} MB`
            : `${numberFormatter.format(cv.bytes / 1024)} KB`;
        label.textContent = `${cv.reviewed ? "CV e kontrolluar" : "CV e ngarkuar"} · ${size}`;
    } else if (unavailable) label.textContent = "Statusi i CV-së nuk u ngarkua.";
    else label.textContent = cv ? "Ende s’keni ngarkuar një CV." : "Duke kontrolluar CV-në…";
    get("hero-cv-status").textContent = cv?.reviewed ? "Teksti është gati për analizë"
        : cv?.has_cv ? "Kontrolloni tekstin e nxjerrë" : "Ngarkoni dhe kontrolloni CV-në";
    renderMatchProgress();
}

function clearCvReview() {
    state.cvReviewVersion = null;
    get("cv-review-form").hidden = true;
    get("cv-review-text").value = "";
    get("review-matches").hidden = true;
    status(get("review-status"));
}

async function openCvReview() {
    if (state.cvBusy) return;
    const token = state.token;
    setCvBusy(true);
    status(get("cv-status"), "Duke lexuar tekstin e CV-së…");
    try {
        const { text, version, reviewed } = await api("/cv/review", { authenticated: true });
        if (token !== state.token) return;
        state.cvReviewVersion = version;
        get("cv-review-text").value = text;
        get("cv-review-form").hidden = false;
        get("review-matches").hidden = !reviewed;
        status(get("cv-status"));
        status(get("review-status"), text ? "" : "Nuk u gjet tekst. Mund të shkruani këtu aftësitë dhe përvojën nga CV-ja.");
        get("cv-review-text").focus();
    } catch {
        if (token === state.token) status(get("cv-status"), "Teksti i CV-së nuk u ngarkua. Provoni përsëri.", "error");
    } finally {
        setCvBusy(false);
    }
}

async function saveCvReview(event) {
    event.preventDefault();
    if (state.cvBusy || !state.cvReviewVersion) return;
    const text = get("cv-review-text").value.trim();
    if (!text) {
        status(get("review-status"), "Shkruani ose ngjitni tekstin e CV-së.", "error");
        return;
    }

    const token = state.token;
    state.cvRevision += 1;
    setCvBusy(true);
    status(get("review-status"));
    try {
        await api("/cv/review", { method: "PUT", body: { text, version: state.cvReviewVersion }, authenticated: true });
        if (token !== state.token) return;
        setCvMeta({ ...state.cvMeta, has_cv: true, reviewed: true });
        clearMatchResults();
        clearAssistant();
        get("review-matches").hidden = false;
        status(get("review-status"), "Teksti i kontrolluar u ruajt.", "success");
    } catch (error) {
        if (token !== state.token) return;
        if (error.status === 409) state.cvReviewVersion = null;
        status(get("review-status"), error.status === 409 ? "CV-ja ka ndryshuar. Hapeni përsëri tekstin." : "Teksti nuk u ruajt. Provoni përsëri.", "error");
    } finally {
        setCvBusy(false);
    }
}

async function refreshCv() {
    const token = state.token;
    const revision = state.cvRevision;
    try {
        const cv = await api("/cv/status", { authenticated: true });
        if (token === state.token && revision === state.cvRevision) setCvMeta(cv);
    } catch {
        if (token === state.token && revision === state.cvRevision) setCvMeta(null, true);
    }
}

function setCvBusy(busy) {
    state.cvBusy = busy;
    setBusy(get("cv-form").querySelector("button[type='submit']"), busy);
    setBusy(get("cv-download"), busy);
    setBusy(get("cv-delete"), busy);
    setBusy(get("cv-review"), busy);
    setBusy(get("cv-review-form").querySelector("button[type='submit']"), busy);
}

async function uploadCv(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = get("cv-input").files[0];
    const token = state.token;
    if (!file || state.cvBusy) return;
    if (file.size > 16_777_215) {
        status(get("cv-status"), "Dokumenti duhet të jetë deri në 16 MB.", "error");
        return;
    }
    state.cvRevision += 1;
    setCvBusy(true);
    status(get("cv-status"), "Duke ngarkuar CV-në…");

    try {
        await api("/cv", { method: "POST", body: new FormData(form), authenticated: true });
        if (token !== state.token) return;
        form.reset();
        setCvMeta({ has_cv: true, bytes: file.size });
        clearCvReview();
        clearMatchResults();
        clearAssistant();
        status(get("cv-status"), "CV-ja u ruajt.", "success");
    } catch (error) {
        if (token !== state.token) return;
        const message = error.status === 413 ? "Dokumenti duhet të jetë deri në 16 MB."
            : error.status === 415 ? "Zgjidhni një dokument PDF ose DOCX të vlefshëm."
                : "CV-ja nuk u ruajt. Provoni përsëri.";
        status(get("cv-status"), message, "error");
    } finally {
        setCvBusy(false);
    }
}

async function downloadCv() {
    if (state.cvBusy) return;
    const token = state.token;
    setCvBusy(true);
    status(get("cv-status"));
    try {
        const response = await api("/cv", { authenticated: true, raw: true });
        const file = await response.blob();
        if (token !== state.token) return;
        const download = document.createElement("a");
        const url = URL.createObjectURL(file);
        download.href = url;
        download.download = response.headers.get("Content-Disposition")?.match(/\bcv\.(pdf|docx|bin)\b/)?.[0] || "cv";
        download.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch {
        if (token === state.token) status(get("cv-status"), "CV-ja nuk u shkarkua. Provoni përsëri.", "error");
    } finally {
        setCvBusy(false);
    }
}

async function deleteCv() {
    if (state.cvBusy) return;
    const token = state.token;
    state.cvRevision += 1;
    setCvBusy(true);
    status(get("cv-status"));
    try {
        await api("/cv", { method: "DELETE", authenticated: true });
        if (token !== state.token) return;
        setCvMeta({ has_cv: false });
        clearCvReview();
        clearMatchResults();
        clearAssistant();
        status(get("cv-status"), "CV-ja u fshi.", "success");
    } catch (error) {
        if (token !== state.token) return;
        if (error.status === 404) setCvMeta({ has_cv: false });
        else status(get("cv-status"), "CV-ja nuk u fshi. Provoni përsëri.", "error");
    } finally {
        setCvBusy(false);
    }
}

async function requestAssistant(event) {
    event.preventDefault();
    if (!state.profile) {
        openAuth("login");
        return;
    }

    const { opening, task, background, language, tone } = Object.fromEntries(new FormData(event.currentTarget));
    const button = get("assistant-submit");
    const select = get("assistant-opening");
    if (!opening || button.disabled) return;
    const token = state.token;
    const cvRevision = state.cvRevision;
    const useCv = get("assistant-use-cv").checked;
    clearAssistant();
    setBusy(button, true);
    select.disabled = true;
    status(get("assistant-status"), "Gemini po përgatit përgjigjen…");

    try {
        const { text } = await api(`/openings/${opening}/assistant`, {
            method: "POST", body: { task, background, use_cv: useCv, language: task === "cover-letter" ? language : "sq", tone: task === "cover-letter" ? tone : "professional" }, authenticated: true
        });
        if (token !== state.token || select.value !== opening || (useCv && cvRevision !== state.cvRevision)) return;
        const letter = task === "cover-letter";
        const target = get(letter ? "letter-draft" : "assistant-result");
        if (letter) target.value = text;
        else target.textContent = text;
        get("letter-draft-label").hidden = !letter;
        get("download-draft").hidden = !letter;
        get("assistant-result").hidden = letter;
        get("assistant-empty").hidden = true;
        get("copy-result").hidden = false;
        status(get("assistant-status"), "Përgjigjja është gati.", "success");
        if (state.view === "assistant") target.focus();
    } catch (error) {
        if (token !== state.token || select.value !== opening || (useCv && cvRevision !== state.cvRevision)) return;
        get("assistant-review-link").hidden = error.status !== 409;
        const message = error.status === 409 ? "Kontrolloni tekstin e CV-së përpara se të vazhdoni."
            : error.status === 429 ? "Provoni përsëri pas një minute."
            : error.status === 404 ? "Kjo shpallje nuk është më aktive."
                : "Asistenti nuk është i disponueshëm për momentin. Provoni përsëri.";
        status(get("assistant-status"), message, "error");
    } finally {
        setBusy(button, false);
        select.disabled = false;
    }
}

function prepareOpening(id, title) {
    const select = get("assistant-opening");
    if (![...select.options].some(option => Number(option.value) === id)) {
        select.add(new Option(title, id));
        select.disabled = false;
        get("assistant-submit").disabled = false;
    }
    select.value = id;
    get("assistant-form").querySelector('[value="cover-letter"]').checked = true;
    updateAssistantTask();
    clearAssistant();
    get("job-dialog").close();
    window.location.hash = "asistenti";
}

function updateAssistantTask() {
    const task = get("assistant-form").elements.task.value;
    get("letter-options").hidden = task !== "cover-letter";
    const useCv = get("assistant-use-cv");
    useCv.disabled = task === "cv-advice";
    useCv.checked = task === "cover-letter" || task === "cv-advice";
}

function assistantText() {
    return get("letter-draft-label").hidden ? get("assistant-result").textContent : get("letter-draft").value;
}

function downloadText(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const download = document.createElement("a");
    download.href = url;
    download.download = filename;
    download.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
}

document.addEventListener("click", event => {
    if (event.target.closest("[data-login]")) openAuth("login");
    const close = event.target.closest("[data-close]");
    if (close) close.closest("dialog").close();
});
window.addEventListener("hashchange", setView);
get("search-form").addEventListener("submit", event => {
    event.preventDefault();
    searchFor(get("search-input").value);
});
get("search-input").addEventListener("search", event => {
    if (!event.target.value && state.query) searchFor("");
});
for (const id of [...Object.values(openingFilterFields), "sort-filter"]) {
    get(id).addEventListener(id === "location-filter" ? "input" : "change", () => {
        state.visible = pageSize;
        renderJobs();
        if (id === "sort-filter" && get(id).value === "match" && !matching.report?.matches.length) {
            window.location.hash = "perputhjet";
        }
    });
}
get("more-jobs").addEventListener("click", () => {
    const previouslyVisible = state.visible;
    state.visible += pageSize;
    renderJobs();
    get("job-list").querySelectorAll(".job-title")[previouslyVisible]?.focus({ preventScroll: true });
});
get("header-login").addEventListener("click", () => openAuth("login"));
get("header-register").addEventListener("click", () => openAuth("register"));
get("auth-switch").addEventListener("click", () => setAuthMode(state.authMode === "register" ? "login" : "register"));
get("auth-form").addEventListener("submit", submitAuth);
get("detail-save").addEventListener("click", () => {
    if (state.detail) void toggleSaved(state.detail.job);
});
get("detail-assistant").addEventListener("click", () => {
    if (state.detail) prepareOpening(state.detail.id, state.detail.job.title);
});
get("assistant-form").addEventListener("submit", requestAssistant);
get("assistant-opening").addEventListener("change", clearAssistant);
for (const task of get("assistant-form").querySelectorAll('[name="task"]')) {
    task.addEventListener("change", updateAssistantTask);
}
get("copy-result").addEventListener("click", async () => {
    try {
        await navigator.clipboard.writeText(assistantText());
        toast("Përgjigjja u kopjua.");
    } catch {
        toast("Zgjidhni tekstin për ta kopjuar.", "error");
    }
});
get("download-draft").addEventListener("click", () => {
    downloadText(assistantText(), "leter-motivuese.txt");
});
get("profile-form").addEventListener("submit", updateProfile);
get("logout-button").addEventListener("click", () => {
    clearSession();
    window.location.hash = "ballina";
    toast("Dolët nga llogaria.");
});
get("cv-form").addEventListener("submit", uploadCv);
get("cv-review").addEventListener("click", openCvReview);
get("cv-review-form").addEventListener("submit", saveCvReview);
get("cv-download").addEventListener("click", downloadCv);
get("cv-delete").addEventListener("click", () => {
    const dialog = get("delete-cv-dialog");
    dialog.returnValue = "cancel";
    dialog.showModal();
});
get("delete-cv-dialog").addEventListener("close", event => {
    if (event.currentTarget.returnValue === "delete") void deleteCv();
});

bindMatching();
bindOpeningAlerts();
setView();
void loadJobs();
void loadSession();
