const db = require("../config/db");
const { activeOpeningCondition, kosovoDateTime } = require("../utils/openingExpiry");

const SavedJobs = {
    getByUserId: async (user_id) => {
        const [rows] = await db.execute(
            `SELECT saved.id, saved.user_id, saved.opening_id,
                    opening.title, opening.category, opening.source, opening.link, opening.location,
                    opening.contract_type, opening.work_mode
             FROM SAVED_JOB AS saved
             JOIN OPENING AS opening ON opening.id = saved.opening_id
             WHERE saved.user_id = ? AND ${activeOpeningCondition}
             ORDER BY saved.id DESC`,
            [user_id, kosovoDateTime()]
        );

        return rows;
    },

    getByUserAndOpening: async (user_id, opening_id) => {
        const [rows] = await db.execute(
            `SELECT id, user_id, opening_id FROM SAVED_JOB
             WHERE user_id = ? AND opening_id = ?`,
            [user_id, opening_id]
        );

        return rows[0] || null;
    },

    create: async ({ user_id, opening_id }) => {
        const [result] = await db.execute(
            `INSERT INTO SAVED_JOB (user_id, opening_id)
             SELECT ?, id FROM OPENING WHERE id = ? AND ${activeOpeningCondition}`,
            [user_id, opening_id, kosovoDateTime()]
        );

        return result.affectedRows ? result.insertId : null;
    },

    deleteByUserAndOpening: async (user_id, opening_id) => {
        const [result] = await db.execute(
            "DELETE FROM SAVED_JOB WHERE user_id = ? AND opening_id = ?",
            [user_id, opening_id]
        );

        return result.affectedRows;
    }
};

module.exports = SavedJobs;
