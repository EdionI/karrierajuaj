module.exports = (req, res, next) => {
    if (req.user?.role !== "admin") {
        return res.status(403).json({ error: "Administrator access is required" });
    }

    return next();
};
