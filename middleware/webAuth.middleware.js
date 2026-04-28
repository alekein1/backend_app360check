exports.webAuth = (req, res, next) => {
  try {
    const user = req.session?.user;

    if (!user) {
      return res.status(401).json({
        ok: false,
        mensaje: "Sesión no válida"
      });
    }

    req.user = user; // 🔥 igual que JWT
    next();

  } catch (error) {
    return res.status(500).json({
      ok: false,
      mensaje: "Error en sesión web"
    });
  }
};

exports.requireWebRole = (rolesPermitidos = []) => {
  return (req, res, next) => {
    const role = req.user?.role;

    if (!role) {
      return res.status(403).json({
        ok: false,
        mensaje: "Acceso denegado"
      });
    }

    const roles = rolesPermitidos.map((item) => item.toLowerCase());

    if (!roles.includes(String(role).toLowerCase())) {
      return res.status(403).json({
        ok: false,
        mensaje: "No tienes permisos"
      });
    }

    next();
  };
};
