const db = require("../config/db");

const UserInfo = {
    getByUserId: async (user_id) => {
        const [rows] = await db.execute(
            "SELECT user_id, name FROM USER_INFO WHERE user_id = ?",
            [user_id]
        );

        return rows[0] || null;
    },

    create: async ({ user_id, name }, connection = db) => {
        const [result] = await connection.execute(
            "INSERT INTO USER_INFO (user_id, name) VALUES (?, ?)",
            [user_id, name]
        );

        return result.affectedRows;
    },

    setName: async ({ user_id, name }) => {
        const [result] = await db.execute(
            `INSERT INTO USER_INFO (user_id, name) VALUES (?, ?)
             ON DUPLICATE KEY UPDATE name = ?`,
            [user_id, name, name]
        );

        return result.affectedRows;
    },

    update: async ({ user_id, name }) => {
        const [result] = await db.execute(
            "UPDATE USER_INFO SET name = ? WHERE user_id = ?",
            [name, user_id]
        );

        return result.affectedRows;
    },

    deleteByUserId: async (user_id) => {
        const [result] = await db.execute(
            "DELETE FROM USER_INFO WHERE user_id = ?",
            [user_id]
        );

        return result.affectedRows;
    }
};

module.exports = UserInfo;
