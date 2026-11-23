const mysql = require("mysql2/promise");

const db = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

// Test database connection
db.getConnection()
    .then((connection) => {
        console.log("Lidhur me sukses me MySQL Database!");
        connection.release();
    })
    .catch((err) => {
        console.error("Gabim lidhjeje:", err.message);
    });

module.exports = db;
