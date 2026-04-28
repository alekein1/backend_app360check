const express = require("express");
const router = express.Router();

const ctrl = require("../controllers/queries.controller");
const { verifyToken } = require("../middleware/auth.middleware");

router.use(verifyToken);

router.post("/plate", ctrl.consultarPorPlaca);
router.post("/cedula", ctrl.consultarPorCedula);
router.get("/mis", ctrl.listarMisConsultas);
router.get("/:id", ctrl.obtenerDetalleConsulta);

module.exports = router;
