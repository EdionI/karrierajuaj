
const db = require("../config/db");

const Openings = {

    // Get all active job openings
    getAll: async () => {
        const [rows] = await db.execute(
            `SELECT * FROM OPENING
             WHERE is_active = TRUE
             ORDER BY created_at DESC`
        );

        return rows;
    },

    // Get a job opening by ID
    getById: async (id) => {
        const [rows] = await db.execute(
            `SELECT * FROM OPENING
             WHERE id = ?`,
            [id]
        );

        return rows[0] || null;
    },

    // Create a new job opening
    create: async (openingData) => {
        const {
            title,
            description,
            link,
            category,
            source
        } = openingData;

        const [result] = await db.execute(
            `INSERT INTO OPENING
             (title, description, link, category, source)
             VALUES (?, ?, ?, ?, ?)`,
            [title, description, link, category, source]
        );

        return result.insertId;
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
