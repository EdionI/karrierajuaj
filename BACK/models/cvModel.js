const db = require("../config/db");

const CV = {
    getByUserId: async (user_id) => {
        const [rows] = await db.execute(
            "SELECT user_id, cv_file, extracted_text FROM CV WHERE user_id = ?",
            [user_id]
        );

        return rows[0] || null;
    },

    getMetadata: async (user_id) => {
        const [rows] = await db.execute(
            "SELECT OCTET_LENGTH(cv_file) AS bytes, extracted_text IS NOT NULL AS reviewed FROM CV WHERE user_id = ?",
            [user_id]
        );

        return rows[0] || null;
    },

    getReviewedText: async (user_id) => {
        const [rows] = await db.execute("SELECT extracted_text FROM CV WHERE user_id = ?", [user_id]);
        return rows[0]?.extracted_text ?? null;
    },

    saveReviewedText: async (user_id, text, version) => {
        const [result] = await db.execute(
            "UPDATE CV SET extracted_text = ? WHERE user_id = ? AND SHA2(cv_file, 256) = ?",
            [text, user_id, version]
        );

        return result.affectedRows > 0;
    },

    create: async ({ user_id, cv_file, extracted_text = null }) => {
        const [result] = await db.execute(
            "INSERT INTO CV (user_id, cv_file, extracted_text) VALUES (?, ?, ?)",
            [user_id, cv_file, extracted_text]
        );

        return result.affectedRows;
    },

    update: async ({ user_id, cv_file, extracted_text = null }) => {
        const [result] = await db.execute(
            "UPDATE CV SET cv_file = ?, extracted_text = ? WHERE user_id = ?",
            [cv_file, extracted_text, user_id]
        );

        return result.affectedRows;
    },

    save: async ({ user_id, cv_file }) => {
        const [result] = await db.execute(
            `INSERT INTO CV (user_id, cv_file, extracted_text) VALUES (?, ?, NULL) AS uploaded
             ON DUPLICATE KEY UPDATE cv_file = uploaded.cv_file, extracted_text = NULL`,
            [user_id, cv_file]
        );

        return result.affectedRows;
    },

    deleteByUserId: async (user_id) => {
        const [result] = await db.execute(
            "DELETE FROM CV WHERE user_id = ?",
            [user_id]
        );

        return result.affectedRows;
    }
};

module.exports = CV;
