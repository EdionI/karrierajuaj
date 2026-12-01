const db = require("../config/db");
const UserInfo = require("./userInfoModel");

const Users = {
    getById: async (id) => {
        const [rows] = await db.execute(
            "SELECT id, email, password_hash, role FROM `USER` WHERE id = ?",
            [id]
        );

        return rows[0] || null;
    },

    getByEmail: async (email) => {
        const [rows] = await db.execute(
            "SELECT id, email, password_hash, role FROM `USER` WHERE email = ?",
            [email]
        );

        return rows[0] || null;
    },

    getAuthUser: async (id) => {
        const [rows] = await db.execute(
            "SELECT id, role FROM `USER` WHERE id = ?",
            [id]
        );

        return rows[0] || null;
    },

    getProfile: async (id) => {
        const [rows] = await db.execute(
            `SELECT u.id, u.email, u.role, info.name
             FROM \`USER\` AS u
             LEFT JOIN USER_INFO AS info ON info.user_id = u.id
             WHERE u.id = ?`,
            [id]
        );

        return rows[0] || null;
    },

    create: async ({ email, password_hash, role = "user" }, connection = db) => {
        const [result] = await connection.execute(
            "INSERT INTO `USER` (email, password_hash, role) VALUES (?, ?, ?)",
            [email, password_hash, role]
        );

        return result.insertId;
    },

    register: async ({ email, password_hash, name }) => {
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            const id = await Users.create({ email, password_hash }, connection);
            await UserInfo.create({ user_id: id, name }, connection);
            await connection.commit();

            return id;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    },

    updateEmail: async (id, email) => {
        const [result] = await db.execute(
            "UPDATE `USER` SET email = ? WHERE id = ?",
            [email, id]
        );

        return result.affectedRows;
    },

    updatePasswordHash: async (id, password_hash) => {
        const [result] = await db.execute(
            "UPDATE `USER` SET password_hash = ? WHERE id = ?",
            [password_hash, id]
        );

        return result.affectedRows;
    },

    updateRole: async (id, role) => {
        const [result] = await db.execute(
            "UPDATE `USER` SET role = ? WHERE id = ?",
            [role, id]
        );

        return result.affectedRows;
    },

    deleteById: async (id) => {
        const [result] = await db.execute(
            "DELETE FROM `USER` WHERE id = ?",
            [id]
        );

        return result.affectedRows;
    }
};

module.exports = Users;
