const db = require("../db/db");
const crypto = require("crypto");

/* =====================================================
   🟢 CREAR TOKEN TEMPORAL (DESDE APP)
   🔐 Requiere JWT válido (verifyToken)
===================================================== */
exports.crearTokenWeb = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        ok: false,
        mensaje: "No autorizado"
      });
    }

    // 🔥 generar token seguro
    const token = crypto.randomBytes(32).toString("hex");

    // 🔥 expira en 1 minuto
    const expiresAt = new Date(Date.now() + 60 * 1000);

    await db.query(
      `INSERT INTO web_access_tokens 
       (user_id, token, expires_at, used, created_at)
       VALUES (?, ?, ?, 0, NOW())`,
      [userId, token, expiresAt]
    );

    res.json({
      ok: true,
      access_token: token,
      expires_in: 60 // segundos
    });

  } catch (error) {
    console.error("❌ Error crearTokenWeb:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error creando token web"
    });
  }
};


/* =====================================================
   🔐 CONSUMIR TOKEN (DESDE LARAVEL)
   👉 devuelve datos del usuario
===================================================== */
exports.consumirTokenWeb = async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({
        ok: false,
        mensaje: "Token requerido"
      });
    }

    const [[registro]] = await db.query(
      `SELECT * FROM web_access_tokens WHERE token = ? LIMIT 1`,
      [token]
    );

    if (!registro) {
      return res.status(401).json({
        ok: false,
        mensaje: "Token inválido"
      });
    }

    if (registro.used) {
      return res.status(400).json({
        ok: false,
        mensaje: "Token ya utilizado"
      });
    }

    if (new Date() > new Date(registro.expires_at)) {
      return res.status(400).json({
        ok: false,
        mensaje: "Token expirado"
      });
    }

    // 🔥 marcar como usado
    await db.query(
      `UPDATE web_access_tokens SET used = 1 WHERE id = ?`,
      [registro.id]
    );

    // 🔥 obtener usuario
    const [[user]] = await db.query(
      `SELECT id, name, email, role FROM users WHERE id = ?`,
      [registro.user_id]
    );

    if (!user) {
      return res.status(404).json({
        ok: false,
        mensaje: "Usuario no encontrado"
      });
    }

    // =========================================
    // 🔥 CREAR SESIÓN REAL (CLAVE)
    // =========================================
    req.session.user = user;

    req.session.save((err) => {
      if (err) {
        console.error("❌ Error guardando sesión:", err);
        return res.status(500).json({
          ok: false,
          mensaje: "No se pudo crear la sesión"
        });
      }

      return res.json({
        ok: true,
        user
      });
    });

  } catch (error) {
    console.error("❌ Error validate:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error validando token"
    });
  }
};
