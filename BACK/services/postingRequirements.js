const { keywords } = require("./openingShortlist");

const optional = /\b(?:preferred|preferable|nice to have|(?:is )?a plus|(?:an )?advantage|preferohet|e preferueshme|e deshirueshme|perparesi|avantazh)\b/;
const required = /\b(?:must have|mandatory|required|e domosdoshme|obligative|detyrueshme|kerkohet|duhet te)\b/;
const qualificationHeadings = [
    /^kerkesat(?: (?:kryesore|e pergjithshme(?: per te gjitha pozitat)?|per kandidaten?|e pozites))?$/,
    /^(?:kualifikimet(?: dhe kriteret)?(?: e kerkuara)?|kriteret(?: e kerkuara| e aplikimit)?|profili juaj|aftesite dhe kualifikimet)$/,
    /^(?:(?:minimum |required |preferred |key )?qualifications(?: and experience)?|education,? qualifications and experience)$/,
    /^(?:(?:job |minimum |key )?requirements(?: and qualifications)?|your profile|who you are)$/,
    /^what (?:you(?:'ll| will)? (?:bring|need)|we(?: are|'re) looking for)$/,
    /^(?:(?:language and computer|(?:required|preferred)) skills|must haves?|nice to haves?)$/
];
const otherHeadings = [
    /^(?:pergjegjesite|detyrat|pershkrimi|cfare ofro(?:jme|n)|ne ofrojme|kompania ofron|rreth|kushtet e punes|benefitet)\b/,
    /^(?:aplikimi|si te aplikoni|afati|dokumentet|lokacioni|pozita|location|deadline|email|only shortlisted)\b/,
    /^(?:responsibilities|(?:your |key |essential )duties|your responsibilities|professional standards)\b/,
    /^(?:what (?:we offer|you(?:'ll| will) (?:do|get|be doing))|what we provide|benefits|about (?:us|the company)|why (?:join|work))\b/,
    /^(?:hiring process|how to apply|please apply|interested candidates)\b/
];
const standaloneRequirements = [
    /^(?:minimum of |at least |(?:minimum )?\d+(?:[.,]\d+)?\+?(?:\s*\([^)]+\))?\s*(?:vjet|vite|years?)\b|(?:se )?paku )/,
    /^(?:punesimi kerkon |kerkohet |kerkohen |must (?:have|hold|be) |required:|(?:preferred|required) (?:certification|qualification|experience|license):)/,
    /^(?:looking for|seeking)\b.{0,140}\b(?:familiar with|experience in|knowledge of|experience with) /,
    /^(?:(?:experience|knowledge|familiarity) (?:with|in|of) |bachelor(?:'s)? degree|master(?:'s)? degree|patente shoferi\b)/
];
const candidateRequirement = /\bkandidat(?:et|ja|i)?\b.{0,60}\bduhet te\b/;
const waived = /^(?:no (?:prior |previous )?experience (?:is )?required|nuk kerkohet pervoje)\b/;
const generalTerms = new Set("familiar familiarity minimum at-least prior relevant practical strong good advanced preferred certification certificate competence knowledge qualified available technology mira njohje mire paraprake ngjashme duhur shkelqyera kerkuara kandidat diploma certifikim perkushtim".split(" "));

const fold = text => text.normalize("NFKD").replace(/\p{M}/gu, "").replaceAll("’", "'").toLowerCase();

function readPostingRequirements(description) {
    const qualifications = [];
    const seen = new Set();
    let inSection = false;
    let preferredSection = false;
    for (const raw of description.split(/\r?\n/)) {
        let line = raw.trim().replace(/^(?:[•●▪–—*-]\s*|\d+[.)]\s+)/u, "");
        if (!line) continue;
        const colon = line.indexOf(":");
        const heading = fold(colon < 0 ? line : line.slice(0, colon)).trim();
        if (qualificationHeadings.some(pattern => pattern.test(heading))) {
            inSection = true;
            preferredSection = optional.test(heading) || heading.startsWith("nice to have");
            if (colon < 0) continue;
            line = line.slice(colon + 1).trim();
        } else if (otherHeadings.some(pattern => pattern.test(heading))) {
            inSection = false;
            preferredSection = false;
            continue;
        }

        const text = fold(line);
        if (!line || waived.test(text) || /(?:@|https?:\/\/)/i.test(line) || seen.has(text)) continue;
        if (!inSection && !candidateRequirement.test(text) && !standaloneRequirements.some(pattern => pattern.test(text))) continue;
        const isPreferred = optional.test(text) || preferredSection;
        const isRequired = required.test(text);
        const essential = isPreferred === isRequired ? null : isRequired;
        seen.add(text);
        qualifications.push({ label: line, posting_quote: line, essential });
    }
    return qualifications;
}

function comparePostingRequirements(description, cv) {
    const resume = keywords(cv);
    return readPostingRequirements(description).map(requirement => {
        const common = [...keywords(requirement.label).keys()].filter(term => resume.has(term) && !generalTerms.has(term));
        return {
            ...requirement,
            assessment: common.length ? "mentioned" : "not_mentioned",
            cv_terms: common.map(term => resume.get(term))
        };
    });
}

module.exports = { readPostingRequirements, comparePostingRequirements };
