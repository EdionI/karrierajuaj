const Openings = require("../models/openingModel");

function startOpeningExpiry() {
    let running = false;

    async function deactivate() {
        if (running) return;
        running = true;
        try {
            const count = await Openings.deactivateExpired();
            if (count) console.log(`[Openings] Deactivated ${count} expired postings.`);
        } catch (error) {
            console.error("[Openings] Could not deactivate expired postings:", error.code || error.message);
        } finally {
            running = false;
        }
    }

    void deactivate();
    const timer = setInterval(deactivate, 60_000).unref();
    return () => clearInterval(timer);
}

module.exports = { startOpeningExpiry };
