const jwt = require("jsonwebtoken");
const jwtConfig = require("../config/jwt");

// ===============================
// VERIFICAR TOKEN
// ===============================
exports.verifyToken = (req, res, next) => {
  try {
    const token = req.headers["authorization"]?.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        ok: false,
        mensaje: "Token no proporcionado"
      });
    }

    jwt.verify(token, jwtConfig.secret, (err, decoded) => {
      if (err) {
        return res.status(401).json({
          ok: false,
          mensaje: "Token inválido"
        });
      }

      // 👇 UNIFICAMOS
      req.usuario = decoded;
      req.user = decoded;

      next();
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      mensaje: "Error verificando token"
    });
  }
};

// ===============================
// VALIDAR ROLES
// ===============================
exports.checkRole = (rolesPermitidos = []) => {
  return (req, res, next) => {

    if (!req.usuario || !req.usuario.role) {
      return res.status(403).json({
        ok: false,
        mensaje: "Acceso denegado"
      });
    }

    const rolUsuario = req.usuario.role.toLowerCase();
    const roles = rolesPermitidos.map(r => r.toLowerCase());

    if (!roles.includes(rolUsuario)) {
      return res.status(403).json({
        ok: false,
        mensaje: "No tienes permisos"
      });
    }

    next();
  };
};