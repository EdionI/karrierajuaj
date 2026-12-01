const SavedJobs = require("../models/savedJobModel");
const { parseId } = require("../utils/validation");

exports.getSavedJobs = async (req, res) => {
    const savedJobs = await SavedJobs.getByUserId(req.user.id);
    return res.json(savedJobs);
};

exports.saveJob = async (req, res) => {
    const opening_id = parseId(req.body?.opening_id);
    if (opening_id === null) {
        return res.status(400).json({ error: "A valid opening_id is required" });
    }

    try {
        const id = await SavedJobs.create({ user_id: req.user.id, opening_id });
        if (id === null) {
            return res.status(404).json({ error: "Opening not found" });
        }

        return res.status(201).json({ id, opening_id });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "Opening is already saved" });
        }
        throw error;
    }
};

exports.removeSavedJob = async (req, res) => {
    const opening_id = parseId(req.params.openingId);
    if (opening_id === null) {
        return res.status(400).json({ error: "Invalid opening ID" });
    }

    const deleted = await SavedJobs.deleteByUserAndOpening(req.user.id, opening_id);
    if (!deleted) {
        return res.status(404).json({ error: "Saved opening not found" });
    }

    return res.status(204).end();
};
