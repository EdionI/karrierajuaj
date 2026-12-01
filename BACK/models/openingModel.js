
const { createHash } = require("node:crypto");
const db = require("../config/db");
const { activeOpeningCondition, kosovoDateTime } = require("../utils/openingExpiry");

const database = (process.env.DB_NAME || "").toLowerCase();
const kosovaJobLock = `karriera:kosovajob:${createHash("sha256").update(database).digest("hex").slice(0, 32)}`;

const publicColumns = "id, title, description, link, category, source, is_active, created_at, updated_at, CAST(expires_at AS CHAR) AS expires_at";

const Openings = {

    // Get all active job openings
    getAll: async () => {
        const [rows] = await db.execute(
            `SELECT ${publicColumns} FROM OPENING
             WHERE ${activeOpeningCondition}
             ORDER BY created_at DESC`,
            [kosovoDateTime()]
        );

        return rows;
    },

    getActiveById: async (id) => {
        const [rows] = await db.execute(
            `SELECT ${publicColumns} FROM OPENING
             WHERE id = ? AND ${activeOpeningCondition}`,
            [id, kosovoDateTime()]
        );

        return rows[0] || null;
    },

    getActiveByIds: async (ids) => {
        const placeholders = ids.map(() => "?").join(", ");
        const [rows] = await db.execute(
            `SELECT id, title, category, description FROM OPENING
             WHERE ${activeOpeningCondition} AND id IN (${placeholders})`,
            [kosovoDateTime(), ...ids]
        );

        return rows;
    },

    // Create a new job opening
    create: async (openingData) => {
        const {
            title,
            description,
            link,
            category,
            source,
            expires_at = null
        } = openingData;

        const [result] = await db.execute(
            `INSERT INTO OPENING
             (title, description, link, category, source, expires_at, is_active)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [title, description, link, category, source, expires_at, !expires_at || expires_at > kosovoDateTime()]
        );

        return result.insertId;
    },

    withKosovaJobLock: async (scan) => {
        const connection = await db.getConnection();
        let locked = false;

        try {
            const [[{ acquired }]] = await connection.execute("SELECT GET_LOCK(?, 0) AS acquired", [kosovaJobLock]);
            if (acquired === null) {
                throw new Error("Could not acquire the KosovaJob scan lock");
            }
            if (acquired !== 1) {
                return false;
            }

            locked = true;
            await scan(connection);
            return true;
        } finally {
            try {
                if (locked) {
                    await connection.execute("SELECT RELEASE_LOCK(?)", [kosovaJobLock]);
                }
            } catch (error) {
                connection.destroy();
                throw error;
            } finally {
                connection.release();
            }
        }
    },

    getKosovaJobOpenings: async (connection) => {
        const [rows] = await connection.execute(
            `SELECT id, link, is_active, CAST(expires_at AS CHAR) AS expires_at
             FROM OPENING
             WHERE link LIKE ? OR link LIKE ? OR link LIKE ? OR link LIKE ?
             ORDER BY expiry_checked_at, id`,
            ["https://kosovajob.com/%", "https://www.kosovajob.com/%",
                "http://kosovajob.com/%", "http://www.kosovajob.com/%"]
        );

        return rows;
    },

    updateKosovaJobExpiry: async ({ id, expires_at }, connection) => {
        await connection.execute(
            `UPDATE OPENING
             SET expires_at = COALESCE(?, expires_at), expiry_checked_at = CURRENT_TIMESTAMP
             WHERE id = ? AND is_active = TRUE`,
            [expires_at, id]
        );
    },

    createIfLinkMissing: async ({ title, description, link, category, source, expires_at = null }, connection) => {
        const [result] = await connection.execute(
            `INSERT INTO OPENING (title, description, link, category, source, expires_at, is_active)
             SELECT ?, ?, ?, ?, ?, ?, ?
             WHERE NOT EXISTS (SELECT 1 FROM OPENING WHERE link = ?)`,
            [title, description, link, category, source, expires_at, !expires_at || expires_at > kosovoDateTime(), link]
        );

        return result.affectedRows > 0;
    },

    deactivateExpired: async () => {
        const [result] = await db.execute(
            "UPDATE OPENING SET is_active = FALSE WHERE is_active = TRUE AND expires_at <= ?",
            [kosovoDateTime()]
        );
        return result.affectedRows;
    },

    // Activate or deactivate a job opening
    setActive: async (id, isActive) => {
        const [result] = await db.execute(
            `UPDATE OPENING
             SET is_active = ?
             WHERE id = ?`,
            [isActive, id]
        );

        return result.affectedRows;
    }
};

module.exports = Openings;
