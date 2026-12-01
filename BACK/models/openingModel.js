
const { createHash } = require("node:crypto");
const db = require("../config/db");
const { publishAlerts } = require("./openingSearchModel");
const { activeOpeningCondition, kosovoDateTime } = require("../utils/openingExpiry");

const database = (process.env.DB_NAME || "").toLowerCase();
const databaseLockKey = createHash("sha256").update(database).digest("hex").slice(0, 32);

const publicColumns = `id, title, description, link, category, source, location, contract_type, work_mode,
    is_active, created_at, updated_at, CAST(expires_at AS CHAR) AS expires_at`;

async function publish(connection, opening, skipExisting = false) {
    const { title, description, link, category, source, location = null, contract_type = null,
        work_mode = null, expires_at = null } = opening;
    const active = !expires_at || expires_at > kosovoDateTime();
    const params = [title, description, link, category, source, location, contract_type, work_mode, expires_at, active];
    const values = skipExisting
        ? "SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM OPENING WHERE link = ?)"
        : "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    if (skipExisting) params.push(link);

    await connection.beginTransaction();
    try {
        const [result] = await connection.execute(
            `INSERT INTO OPENING (title, description, link, category, source, location, contract_type, work_mode, expires_at, is_active)
             ${values}`,
            params
        );
        if (result.affectedRows && active) await publishAlerts(connection, result.insertId, opening);
        await connection.commit();
        return result.affectedRows ? result.insertId : null;
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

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
        const connection = await db.getConnection();
        try {
            return await publish(connection, openingData);
        } finally {
            connection.release();
        }
    },

    withSourceLock: async (source, scan) => {
        const connection = await db.getConnection();
        const lock = `karriera:${source}:${databaseLockKey}`;
        let locked = false;

        try {
            const [[{ acquired }]] = await connection.execute("SELECT GET_LOCK(?, 0) AS acquired", [lock]);
            if (acquired === null) {
                throw new Error("Could not acquire the source scan lock");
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
                await connection.execute("SELECT RELEASE_LOCK(?)", [lock]);
                }
            } catch (error) {
                connection.destroy();
                throw error;
            } finally {
                connection.release();
            }
        }
    },

    getSourceOpenings: async (host, connection) => {
        const [rows] = await connection.execute(
            `SELECT id, link, is_active, location, contract_type, work_mode, CAST(expires_at AS CHAR) AS expires_at
             FROM OPENING
             WHERE link LIKE ? OR link LIKE ? OR link LIKE ? OR link LIKE ?
             ORDER BY expiry_checked_at, id`,
            ["https://", "https://www.", "http://", "http://www."].map(prefix => `${prefix}${host}/%`)
        );

        return rows;
    },

    updateImportedOpening: async ({ id, expires_at = null, location = null, contract_type = null, work_mode = null }, connection) => {
        await connection.execute(
            `UPDATE OPENING
             SET expires_at = COALESCE(?, expires_at), location = COALESCE(?, location),
                 contract_type = COALESCE(?, contract_type), work_mode = COALESCE(?, work_mode),
                 expiry_checked_at = CURRENT_TIMESTAMP
             WHERE id = ? AND is_active = TRUE`,
            [expires_at, location, contract_type, work_mode, id]
        );
    },

    createIfLinkMissing: async (opening, connection) => Boolean(await publish(connection, opening, true)),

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
