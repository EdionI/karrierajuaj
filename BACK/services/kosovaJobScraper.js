const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const path = require("node:path");
const { createInterface } = require("node:readline");
const { parseArgs } = require("node:util");

const backendPath = path.resolve(__dirname, "..");
if (require.main === module) {
    require("dotenv").config({ path: path.join(backendPath, ".env"), quiet: true });
}

const Openings = require("../models/openingModel");

const scanInterval = 2 * 60 * 60 * 1000;
const scanTimeout = 30 * 60 * 1000;
const sources = {
    kosovajob: { host: "kosovajob.com", label: "KosovaJob", flag: "KOSOVAJOB_SCRAPER_ENABLED" },
    portalpune: { host: "portalpune.com", label: "Portal Pune", flag: "PORTALPUNE_SCRAPER_ENABLED" }
};
const contractLabels = {
    "full time": "full_time", "orar i plote": "full_time", "me orar te plote": "full_time",
    "part time": "part_time", "orar i pjesshem": "part_time", "me orar te pjesshem": "part_time",
    "permanent": "permanent", "kohe e pacaktuar": "permanent", "me kohe te pacaktuar": "permanent",
    "fixed term": "fixed_term", "temporary": "fixed_term", "kohe e caktuar": "fixed_term", "me kohe te caktuar": "fixed_term",
    "internship": "internship", "praktike": "internship", "freelance": "freelance"
};

const normalized = (value = "") => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[-_]+/g, " ").trim();

function openingMetadata({ schedule, ...opening }) {
    const contract = normalized(schedule ?? "");
    const label = [contract, opening.location, opening.title].map(value => normalized(value ?? "")).join(" ");
    let work_mode = null;
    if (/\b(?:hybrid|hibrid)\b/.test(label)) work_mode = "hybrid";
    else if (/\b(?:remote|work from home|nga distanca|ne distance)\b/.test(label)) work_mode = "remote";
    else if (/\b(?:on site|onsite|ne zyre)\b/.test(label)) work_mode = "onsite";
    return { ...opening, contract_type: Object.hasOwn(contractLabels, contract) ? contractLabels[contract] : null, work_mode };
}

function getPythonCommand() {
    if (process.env.KOSOVAJOB_PYTHON) {
        return [process.env.KOSOVAJOB_PYTHON];
    }

    const isWindows = process.platform === "win32";
    const candidates = isWindows ? ["Scripts/python.exe", "python.exe"] : ["bin/python"];
    for (const candidate of candidates) {
        const executable = path.join(backendPath, ".venv", candidate);
        if (existsSync(executable)) {
            return [executable];
        }
    }

    return isWindows ? ["py", "-3"] : ["python3"];
}

async function scrapeOpenings(source, knownOpenings, { dryRun, limit, signal }, connection) {
    const [executable, ...args] = getPythonCommand();
    const scriptPath = path.join(backendPath, "scrapers", source + ".py");
    const child = spawn(executable, [...args, scriptPath], {
        stdio: ["pipe", "pipe", "inherit"],
        env: { ...process.env, DB_PASSWORD: undefined, JWT_SECRET: undefined, GEMINI_API_KEY: undefined },
        windowsHide: true,
        timeout: scanTimeout,
        signal
    });

    let processError;
    let found = 0;
    let added = 0;
    child.on("error", error => { processError = error; });
    child.stdin.on("error", error => { processError ??= error; });
    const closed = new Promise(resolve => child.once("close", (code, exitSignal) => resolve({ code, exitSignal })));
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });

    try {
        child.stdin.end(JSON.stringify({ knownOpenings, limit, dryRun }));
        for await (const line of lines) {
            const opening = openingMetadata(JSON.parse(line));
            if (opening.id !== undefined) {
                if (!dryRun) await Openings.updateImportedOpening(opening, connection);
                continue;
            }
            found += 1;
            if (!dryRun && await Openings.createIfLinkMissing(opening, connection)) {
                added += 1;
            }
        }
        const { code, exitSignal } = await closed;
        if (processError || code !== 0) {
            const reason = processError?.message || exitSignal || `exit code ${code}`;
            throw new Error(`Python scan stopped after inserting ${added} openings: ${reason}`);
        }
        console.log(`[${sources[source].label}] ${dryRun ? `${found} openings ready to import (dry run)` : `${added} openings added`}`);
    } finally {
        lines.close();
        if (child.exitCode === null && child.signalCode === null) {
            child.kill();
        }
        await closed;
    }
}

async function scanSource(source, options = {}) {
    const ran = await Openings.withSourceLock(source, async connection => {
        const knownOpenings = await Openings.getSourceOpenings(sources[source].host, connection);
        await scrapeOpenings(source, knownOpenings, options, connection);
    });
    if (!ran) {
        console.log(`[${sources[source].label}] Another scan already holds the lock`);
    }
}

function startSource(source) {
    if (process.env[sources[source].flag] === "false") {
        return () => {};
    }

    let activeScan;
    const run = async () => {
        if (activeScan) {
            return;
        }

        activeScan = new AbortController();
        try {
            await scanSource(source, { signal: activeScan.signal });
        } catch (error) {
            if (!activeScan.signal.aborted) {
                console.error(`[${sources[source].label}] ${error.message}`);
            }
        } finally {
            activeScan = null;
        }
    };

    void run();
    const timer = setInterval(run, scanInterval).unref();
    return () => {
        clearInterval(timer);
        activeScan?.abort();
    };
}

function startOpeningImports() {
    const stop = Object.keys(sources).map(startSource);
    return () => stop.forEach(callback => callback());
}

if (require.main === module) {
    const db = require("../config/db");

    async function main() {
        const { values } = parseArgs({
            options: {
                "dry-run": { type: "boolean" },
                limit: { type: "string" },
                source: { type: "string", default: "kosovajob" }
            }
        });
        const limit = values.limit === undefined ? undefined : Number(values.limit);
        if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
            throw new Error("--limit must be a positive integer");
        }
        if (!Object.hasOwn(sources, values.source)) throw new Error("--source must be kosovajob or portalpune");
        await scanSource(values.source, { dryRun: values["dry-run"], limit });
    }

    main().catch(error => {
        console.error(`[Opening import] ${error.message}`);
        process.exitCode = 1;
    }).finally(() => db.end());
}

module.exports = { startOpeningImports };
