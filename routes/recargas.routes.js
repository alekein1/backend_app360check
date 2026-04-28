const express = require("express");
const router = express.Router();

const ctrl = require("../controllers/recargas.controller");
const webCtrl = require("../controllers/webRecargas.controller");
const { verifyToken, checkRole } = require("../middleware/auth.middleware");
const upload = require("../middleware/upload.middleware");
const { webAuth, requireWebRole } = require("../middleware/webAuth.middleware");

// ==========================
// 🟢 RUTAS WEB (Laravel)
// ==========================
router.post("/", webAuth, upload.single("voucher"), ctrl.crearRecarga);
router.get("/mis", webAuth, ctrl.misRecargas);
router.get("/saldo", webAuth, webCtrl.obtenerMiSaldoWeb);

// ==========================
// 📱 RUTAS APP (JWT)
// ==========================
router.get("/mis-app", verifyToken, ctrl.misRecargas);
router.get("/saldo-app", verifyToken, webCtrl.obtenerMiSaldoWeb);

// ==========================
// 🟣 ADMIN WEB (Laravel)
// ==========================
router.get("/web/admin", webAuth, requireWebRole(["admin"]), webCtrl.listarRecargasAdminWeb);
router.get("/web/admin/:id", webAuth, requireWebRole(["admin"]), webCtrl.obtenerDetalleRecargaAdminWeb);
router.put("/web/admin/:id/approve", webAuth, requireWebRole(["admin"]), webCtrl.aprobarRecargaAdminWeb);

// ==========================
// 🔴 ADMIN (JWT)
// ==========================
router.get("/admin", verifyToken, checkRole(["admin"]), webCtrl.listarRecargasAdminWeb);
router.put("/:id/approve", verifyToken, checkRole(["admin"]), ctrl.aprobarRecarga);
router.put("/:id/reject", verifyToken, checkRole(["admin"]), ctrl.rechazarRecarga);

module.exports = router;
