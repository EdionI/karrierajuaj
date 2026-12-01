const { createHash } = require("node:crypto");
const CV = require("../models/cvModel");
const detectCvFileType = require("../utils/cvFileType");
const { cvTextLimit, extractCvText } = require("../utils/extractCvText");

exports.getStatus = async (req, res) => {
    const cv = await CV.getMetadata(req.user.id);
    return res.json({ has_cv: cv !== null, bytes: cv?.bytes ?? null, reviewed: Boolean(cv?.reviewed) });
};

exports.getReview = async (req, res) => {
    const cv = await CV.getByUserId(req.user.id);
    if (!cv) return res.status(404).json({ error: "Ngarkoni fillimisht një CV." });

    const version = createHash("sha256").update(cv.cv_file).digest("hex");
    const text = cv.extracted_text ?? await extractCvText(cv.cv_file);
    return res.json({ text, version, reviewed: cv.extracted_text !== null });
};

exports.saveReview = async (req, res) => {
    const { text, version } = req.body || {};
    if (typeof text !== "string" || !text.trim() || text.length > cvTextLimit ||
        typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version)) {
        return res.status(400).json({ error: "Shkruani deri në 12 000 karaktere nga CV-ja." });
    }

    if (!(await CV.saveReviewedText(req.user.id, text.trim(), version))) {
        return res.status(409).json({ error: "CV-ja ka ndryshuar. Hapeni përsëri për kontroll." });
    }
    return res.status(204).end();
};

exports.saveCv = async (req, res) => {
    await CV.save({ user_id: req.user.id, cv_file: req.file.buffer });
    return res.json({ message: "CV saved" });
};

exports.downloadCv = async (req, res) => {
    const cv = await CV.getByUserId(req.user.id);
    if (!cv) {
        return res.status(404).json({ error: "CV not found" });
    }

    const type = await detectCvFileType(cv.cv_file);
    return res.attachment(`cv.${type?.extension || "bin"}`).set({
        "Content-Type": type?.mime || "application/octet-stream",
        "Content-Length": String(cv.cv_file.length),
        "X-Content-Type-Options": "nosniff"
    }).end(cv.cv_file);
};

exports.deleteCv = async (req, res) => {
    const deleted = await CV.deleteByUserId(req.user.id);
    if (!deleted) {
        return res.status(404).json({ error: "CV not found" });
    }

    return res.status(204).end();
};
