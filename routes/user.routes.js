const express = require("express");
const router = express.Router();
const userController = require("../controllers/user.controller");
const { verifyToken, checkRole } = require("../middleware/auth.middleware");

router.post("/register", userController.registrarUsuario);
router.post("/verify-register", userController.verificarRegistro);
router.post("/login", userController.login);
router.post("/forgot-password", userController.forgotPassword);
router.post("/reset-password", userController.resetPassword);
router.post("/crear-admin", userController.crearAdmin);
router.get("/admin", verifyToken, checkRole(["admin"]), userController.listarUsuariosAdmin);

module.exports = router;