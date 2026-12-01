const Openings = require("../models/openingModel");
const { isOpeningLink } = require("../utils/validation");
const { parseOpeningExpiry } = require("../utils/openingExpiry");
const { contractTypes, workModes } = require("../public/js/openingSearch");


// GET - All active openings
exports.getAllOpenings = async (req, res) => {
    try {
        const openings = await Openings.getAll();
        res.status(200).json(openings);
    } catch (error) {
        console.error("Error fetching openings:", error);
        res.status(500).json({ error: "Database error" });
    }
};

// GET - Opening by ID
exports.getOpeningById = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id < 1) {
            return res.status(400).json({ error: "Invalid ID" });
        }

        const opening = await Openings.getActiveById(id);

        if (!opening) {
            return res.status(404).json({ error: "Opening not found" });
        }

        res.status(200).json(opening);
    } catch (error) {
        console.error("Error fetching opening:", error);
        res.status(500).json({ error: "Database error" });
    }
};

// POST - Create opening
exports.createOpening = async (req, res) => {
    try {
        const { title, description, link, category, source, expires_at, location, contract_type, work_mode } = req.body || {};

        if ([title, description, link, category, source].some(
            value => typeof value !== "string" || !value.trim()
        )) {
            return res.status(400).json({
                error: "All fields are required"
            });
        }
        if (!isOpeningLink(link.trim())) {
            return res.status(400).json({ error: "Use an HTTP or HTTPS link to a job posting" });
        }
        const expiry = parseOpeningExpiry(expires_at);
        if (expires_at != null && expiry === null) {
            return res.status(400).json({ error: "Use YYYY-MM-DD HH:mm:ss in Kosovo local time for expires_at" });
        }
        if ((location != null && (typeof location !== "string" || [...location.trim()].length > 255)) ||
            (contract_type != null && (typeof contract_type !== "string" || !Object.hasOwn(contractTypes, contract_type))) ||
            (work_mode != null && (typeof work_mode !== "string" || !Object.hasOwn(workModes, work_mode)))) {
            return res.status(400).json({ error: "Invalid location, contract type, or work mode" });
        }

        const id = await Openings.create({
            title: title.trim(),
            description: description.trim(),
            link: link.trim(),
            category: category.trim(),
            source: source.trim(),
            location: location?.trim() || null,
            contract_type,
            work_mode,
            expires_at: expiry
        });

        res.status(201).json({
            message: "Opening created successfully",
            id
        });
    } catch (error) {
        console.error("Error creating opening:", error);
        res.status(500).json({ error: "Database error" });
    }
};
