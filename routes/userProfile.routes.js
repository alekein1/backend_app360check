const express = require("express");
const router = express.Router();

const ctrl = require("../controllers/userProfile.controller");
const { verifyToken } = require("../middleware/auth.middleware");
const upload = require("../middleware/upload.middleware");

/* =========================
   🔐 PROTEGER TODO
========================= */
router.use(verifyToken);

/* =========================
   👤 PERFIL
========================= */

// Obtener perfil
router.get("/", ctrl.obtenerPerfil);

// Actualizar perfil
router.put("/", ctrl.actualizarPerfil);

// Eliminar cuenta
router.delete("/", ctrl.eliminarCuenta);

/* =========================
   📸 FOTO PERFIL
========================= */

router.post(
  "/photo",
  upload.single("photo"),
  async (req, res, next) => {
    await upload.heicFix(req); // 🔥 convertir si es HEIC
    next();
  },
  ctrl.subirFotoPerfil
);

module.exports = router;