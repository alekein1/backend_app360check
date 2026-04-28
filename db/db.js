const mysql = require("mysql2");
require("dotenv").config();

const dbTimezone = process.env.DB_TIMEZONE || "-05:00";

// Configuración de la conexión a la base de datos
const pool = mysql.createPool({
  host: process.env.DB_HOST || "177.234.234.248",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "vehicheck_user",
  password: process.env.DB_PASSWORD || "1shVu&RG5^y3",
  database: process.env.DB_NAME || "vehicheck_app",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  timezone: dbTimezone
});

// Forzar zona horaria Ecuador en cada conexión del pool
pool.on("connection", (connection) => {
  connection.query("SET time_zone = ?", [dbTimezone]);
});

// Exportamos la promesa para facilitar el uso de async/await
module.exports = pool.promise();
