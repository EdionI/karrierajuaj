const express = require("express");
const authenticate = require("../middleware/authMiddleware");
const searches = require("../models/openingSearchModel");
const { parseId } = require("../utils/validation");
const { contractTypes, workModes } = require("../public/js/openingSearch");

const router = express.Router();
router.use(["/saved-searches", "/job-alerts"], authenticate);

router.get("/saved-searches", async (req, res) => res.json(await searches.getSearches(req.user.id)));

router.post("/saved-searches", async (req, res) => {
    const criteria = {};
    for (const [field, limit] of Object.entries({ query_text: 100, category: 100, location: 255, contract_type: 20, work_mode: 10 })) {
        const value = req.body?.[field] ?? "";
        if (typeof value !== "string" || [...value.trim()].length > limit) {
            return res.status(400).json({ error: "Kriteret e kërkimit nuk janë të vlefshme." });
        }
        criteria[field] = value.trim();
    }
    if ((criteria.contract_type && !Object.hasOwn(contractTypes, criteria.contract_type)) ||
        (criteria.work_mode && !Object.hasOwn(workModes, criteria.work_mode))) {
        return res.status(400).json({ error: "Lloji i kontratës ose i punës nuk është i vlefshëm." });
    }
    const id = await searches.saveSearch(req.user.id, criteria);
    return res.status(201).json({ id, ...criteria });
});

router.delete("/saved-searches/:id", async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return res.sendStatus(400);
    return res.sendStatus(await searches.removeSearch(req.user.id, id) ? 204 : 404);
});

router.get("/job-alerts", async (req, res) => res.json(await searches.getAlerts(req.user.id)));

router.put("/job-alerts/:id/read", async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) return res.sendStatus(400);
    await searches.markRead(req.user.id, id);
    return res.sendStatus(204);
});

module.exports = router;
