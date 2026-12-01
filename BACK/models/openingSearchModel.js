const db = require("../config/db");
const { matchesOpening } = require("../public/js/openingSearch");
const { kosovoDateTime } = require("../utils/openingExpiry");

async function getSearches(userId) {
    const [rows] = await db.execute(
        "SELECT id, query_text, category, location, contract_type, work_mode FROM SAVED_SEARCH WHERE user_id = ? ORDER BY id DESC",
        [userId]
    );
    return rows;
}

async function saveSearch(userId, { query_text, category, location, contract_type, work_mode }) {
    const [result] = await db.execute(
        `INSERT INTO SAVED_SEARCH (user_id, query_text, category, location, contract_type, work_mode)
         VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [userId, query_text, category, location, contract_type, work_mode]
    );
    return result.insertId;
}

async function removeSearch(userId, id) {
    const [result] = await db.execute("DELETE FROM SAVED_SEARCH WHERE user_id = ? AND id = ?", [userId, id]);
    return result.affectedRows > 0;
}

async function publishAlerts(connection, openingId, opening) {
    const [searches] = await connection.execute("SELECT user_id, query_text, category, location, contract_type, work_mode FROM SAVED_SEARCH");
    const users = new Set(searches.filter(search => matchesOpening(opening, search)).map(search => search.user_id));
    if (!users.size) return;
    await connection.query("INSERT INTO OPENING_ALERT (user_id, opening_id) VALUES ?", [[...users].map(userId => [userId, openingId])]);
}

async function getAlerts(userId) {
    const [rows] = await db.execute(
        `SELECT alert.opening_id, opening.title, opening.category, opening.source, opening.location, alert.created_at, alert.read_at,
                SUM(alert.read_at IS NULL) OVER () AS unread_count
         FROM OPENING_ALERT AS alert
         JOIN OPENING AS opening ON opening.id = alert.opening_id
         WHERE alert.user_id = ? AND opening.is_active = TRUE AND (opening.expires_at IS NULL OR opening.expires_at > ?)
         ORDER BY alert.read_at IS NULL DESC, alert.created_at DESC, alert.opening_id DESC LIMIT 100`,
        [userId, kosovoDateTime()]
    );
    return {
        unread: Number(rows[0]?.unread_count || 0),
        alerts: rows.map(({ unread_count, ...alert }) => alert)
    };
}

async function markRead(userId, openingId) {
    await db.execute(
        "UPDATE OPENING_ALERT SET read_at = CURRENT_TIMESTAMP WHERE user_id = ? AND opening_id = ? AND read_at IS NULL",
        [userId, openingId]
    );
}

module.exports = { getSearches, saveSearch, removeSearch, publishAlerts, getAlerts, markRead };
