const stopWords = new Set((
    "dhe ose per nga mbi nen nje cdo jane ishte kete keta tyre sipas duhet mund pune punes punesim pozite pozita " +
    "kompani kompania aplikoni aplikim kerkohet kerkesat kriteret detyrat preferohet kosovo kosove prishtine pristina " +
    "the and to for of in is are or with you your our we a an as at by job role company apply position work team " +
    "requirements required preferred responsibilities ability skills experience years year full time professional " +
    "pervoje aftesi vite vjet detyre aplikimit kandidat candidate candidates kandidati kandidate njohuri nivel it " +
    "junior senior intern internship entry level specialist officer fluent using built degree bachelor master " +
    "praktikant praktike specialist zyrtar diplomuar diplome rrjedhshem"
).split(" "));

const groups = [
    "developer developers zhvillues zhvilluesi zhvillim programues programim",
    "software softuer softuerik softuerike",
    "technology teknologji teknologjise informatik informatikes itsector",
    "programming coding kodim",
    "engineering engineer inxhinieri inxhinier inxhiniere",
    "javascript js",
    "analytics analyst analist analiste analize analiza analizes",
    "data dhenat dhenave",
    "reporting reports report raportim raporte raportet raporteve",
    "finance financial financa financave financiare financiar",
    "accounting accountant kontabilitet kontabilist kontabiliste",
    "sales sale shitje shitjes shites shitese",
    "recruiting recruiter recruitment rekrutim rekrutues rekrutuese",
    "customer-support klientet klienteve klientit klientela",
    "management manager menaxhment menaxhim menaxher menaxhere",
    "administration administrative administrator administrate administrativ administrative",
    "marketing marketer reklamim reklamave",
    "design designer dizajn dizajner dizajnere",
    "procurement purchasing prokurim prokurimit blerje blerjeve",
    "logistics logistics logjistike logjistikes",
    "nursing nurse infermier infermiere infermierise",
    "teacher teaching mesimdhenes mesimdhenese mesimdhenie mesimdhenies",
    "english anglisht angleze anglishten",
    "german gjermanisht gjermane gjermanishten",
    "french frengjisht frenge frengjishten",
    "albanian shqip shqipe shqipen"
];
const languages = new Set(["english", "german", "french", "albanian"]);

const aliases = new Map();
for (const group of groups) {
    const [canonical, ...variants] = group.split(" ");
    for (const variant of variants) aliases.set(variant, canonical);
}

function keywords(text) {
    const normalized = text.normalize("NFKD").replace(/\p{M}/gu, "").replace(/\bIT\b/g, "itsector").toLowerCase()
        .replace(/\b(?:customer (?:service|support)|sherbim(?:i|it)? (?:ndaj|te) klient(?:it|eve))\b/g, "customer-support")
        .replace(/\b(?:sales|business) develop(?:er|ers|ment)\b/g, "sales")
        .replace(/\b(?:computer science|shkenca kompjuterike)\b/g, "computerscience")
        .replace(/\bnode[. ]js\b/g, "nodejs");
    const terms = new Map();
    for (const word of normalized.match(/[a-z][a-z0-9]*(?:-support|[+#]+)?/g) || []) {
        if (word.length < 3 && !["ui", "ux", "hr", "js", "c#", "c++"].includes(word)) continue;
        if (!stopWords.has(word)) terms.set(aliases.get(word) || word, word);
    }
    return terms;
}

function rankByKeywords(cv, openings) {
    const resume = keywords(cv);
    const frequency = new Map();
    const jobs = openings.map(opening => {
        const title = keywords(opening.title);
        const category = keywords(opening.category);
        const description = keywords(opening.description);
        const terms = new Set([...title.keys(), ...category.keys(), ...description.keys()]);
        for (const term of terms) frequency.set(term, (frequency.get(term) || 0) + 1);
        return { opening, title, category, description };
    });
    const weight = term => (0.55 + Math.log((1 + jobs.length) / (1 + frequency.get(term)))) * (languages.has(term) ? 0.35 : 1);

    return jobs.map(({ opening, title, category, description }) => {
        const common = new Set();
        const coverage = (field, terms, fieldWeight, limit = Infinity) => {
            let total = 0;
            let overlap = 0;
            const matches = [];
            for (const [term, word] of terms) {
                const importance = weight(term);
                total += importance;
                if (resume.has(term)) {
                    overlap += importance;
                    common.add(term);
                    matches.push({ opening_term: word, cv_term: resume.get(term), weight: importance });
                }
            }
            const denominator = Math.min(total, limit);
            return {
                field,
                weight: total ? fieldWeight : 0,
                matched_weight: overlap,
                total_weight: total,
                denominator,
                coverage: denominator ? Math.min(1, overlap / denominator) : 0,
                terms: matches
            };
        };
        const fields = [
            coverage("title", title, 0.50),
            coverage("category", category, 0.10),
            coverage("description", description, 0.40)
        ];
        const availableWeight = fields.reduce((sum, field) => sum + field.weight, 0);
        const weightedCoverage = fields.reduce((sum, field) => sum + field.weight * field.coverage, 0);
        const roleMatch = [...common].some(term => !languages.has(term) || title.has(term));
        const score = availableWeight && roleMatch ? Math.round(100 * weightedCoverage / availableWeight) : 0;
        const sharedWords = [...common].sort((a, b) => weight(b) - weight(a)).slice(0, 5).map(term => resume.get(term));
        return {
            opening,
            score,
            sharedWords,
            scoreBreakdown: { fields, available_weight: availableWeight, role_match: roleMatch },
            summary: sharedWords.length ? `Fjalë të përbashkëta me CV-në: ${sharedWords.join(", ")}.` : "Nuk u gjetën fjalë kyçe të përbashkëta me CV-në."
        };
    }).sort((a, b) => b.score - a.score || b.sharedWords.length - a.sharedWords.length);
}

module.exports = { keywords, rankByKeywords };
