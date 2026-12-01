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
const scriptPath = path.join(backendPath, "scrapers", "kosovajob.py");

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

async function scrapeOpenings(knownOpenings, { dryRun, limit, signal }, connection) {
    const [executable, ...args] = getPythonCommand();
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
            const opening = JSON.parse(line);
            if (opening.id !== undefined) {
                if (!dryRun) await Openings.updateKosovaJobExpiry(opening, connection);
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
        console.log(`[KosovaJob] ${dryRun ? `${found} openings ready to import (dry run)` : `${added} openings added`}`);
    } finally {
        lines.close();
        if (child.exitCode === null && child.signalCode === null) {
            child.kill();
        }
        await closed;
    }
}

async function scanKosovaJob(options = {}) {
    const ran = await Openings.withKosovaJobLock(async connection => {
        const knownOpenings = await Openings.getKosovaJobOpenings(connection);
        await scrapeOpenings(knownOpenings, options, connection);
    });
    if (!ran) {
        console.log("[KosovaJob] Another scan already holds the lock");
    }
}

function startKosovaJobScraper() {
    if (process.env.KOSOVAJOB_SCRAPER_ENABLED === "false") {
        return () => {};
    }

    let activeScan;
    const run = async () => {
        if (activeScan) {
            return;
        }

        activeScan = new AbortController();
        try {
            await scanKosovaJob({ signal: activeScan.signal });
        } catch (error) {
            if (!activeScan.signal.aborted) {
                console.error(`[KosovaJob] ${error.message}`);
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

if (require.main === module) {
    const db = require("../config/db");

    async function main() {
        const { values } = parseArgs({
            options: {
                "dry-run": { type: "boolean" },
                limit: { type: "string" }
            }
        });
        const limit = values.limit === undefined ? undefined : Number(values.limit);
        if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) {
            throw new Error("--limit must be a positive integer");
        }
        await scanKosovaJob({ dryRun: values["dry-run"], limit });
    }

    main().catch(error => {
        console.error(`[KosovaJob] ${error.message}`);
        process.exitCode = 1;
    }).finally(() => db.end());
}

module.exports = { startKosovaJobScraper };
