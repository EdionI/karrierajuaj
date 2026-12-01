const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const auth = require("../config/auth");
const Users = require("../models/userModel");
const { parseName } = require("../utils/validation");

const saltRounds = 12;

function parseEmail(value) {
    const email = typeof value === "string" ? value.trim().toLowerCase() : "";
    return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

exports.register = async (req, res) => {
    const { email: suppliedEmail, password, name: suppliedName } = req.body || {};
    const email = parseEmail(suppliedEmail);
    const name = parseName(suppliedName);

    if (!email || !name) {
        return res.status(400).json({ error: "A valid email and a name of up to 100 characters are required" });
    }

    if (typeof password !== "string" || [...password].length < 8 || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ error: "Password must be at least 8 characters and at most 72 bytes" });
    }

    const password_hash = await bcrypt.hash(password, saltRounds);
    try {
        const id = await Users.register({ email, password_hash, name });
        return res.status(201).json({ id, email, name, role: "user" });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "Email is already registered" });
        }
        throw error;
    }
};

exports.login = async (req, res) => {
    const { email: suppliedEmail, password } = req.body || {};
    const email = parseEmail(suppliedEmail);

    if (!email || typeof password !== "string" || !password || Buffer.byteLength(password) > 72) {
        return res.status(400).json({ error: "A valid email and password are required" });
    }

    const user = await Users.getByEmail(email);
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = jwt.sign({}, auth.secret, {
        algorithm: auth.algorithm,
        expiresIn: auth.expiresIn,
        subject: String(user.id)
    });

    return res.set("Cache-Control", "no-store").json({ token });
};
