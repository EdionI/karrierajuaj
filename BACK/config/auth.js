const secret = process.env.JWT_SECRET;

if (!secret || !secret.trim()) {
    throw new Error("Set JWT_SECRET before starting Karriera Juaj");
}

module.exports = { secret, algorithm: "HS256", expiresIn: "1h" };
