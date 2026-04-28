const express = require("express");
const router = express.Router();

const ctrl = require("../controllers/webAccess.controller");
const { verifyToken } = require("../middleware/auth.middleware");

// 🔐 Crear token (requiere JWT)
router.post("/create", verifyToken, ctrl.crearTokenWeb);

// 🔥 Validar token (SIN JWT)
router.post("/validate", ctrl.consumirTokenWeb);

module.exports = router;