const nodemailer = require("nodemailer");

// Configuración de Nodemailer - LLENA TUS CREDENCIALES AQUÍ
let transporter;
try {
  transporter = nodemailer.createTransport({
    host: "mail.pqautoexpert.ec",
    port: 465,
    secure: true,
    auth: {
      user: "noreply@pqautoexpert.ec",
      pass: "PQautoexpert2026",
    },
  });
} catch (error) {
  console.error("Error creando transporter:", error);
  transporter = null;
}

module.exports = transporter;