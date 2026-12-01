const jwt = require("jsonwebtoken");
const auth = require("../config/auth");
const Users = require("../models/userModel");
const { parseId } = require("../utils/validation");

module.exports = async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const token = req.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token) {
        return res.set("WWW-Authenticate", "Bearer").status(401).json({ error: "Bearer token is required" });
    }

    let claims;
    try {
        claims = jwt.verify(token, auth.secret, { algorithms: [auth.algorithm] });
    } catch (error) {
        return res.set("WWW-Authenticate", 'Bearer error="invalid_token"')
            .status(401).json({ error: "Invalid or expired token" });
    }

    const id = parseId(claims?.sub);
    const user = id === null ? null : await Users.getAuthUser(id);
    if (!user) {
        return res.set("WWW-Authenticate", 'Bearer error="invalid_token"')
            .status(401).json({ error: "Invalid authenticated user" });
    }

    req.user = user;
    return next();
};
