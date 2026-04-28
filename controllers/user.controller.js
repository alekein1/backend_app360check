const db = require("../db/db");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const jwtConfig = require("../config/jwt");
const transporter = require("../config/email");


// Función para generar código de 6 dígitos
function generarCodigo() {
  return crypto.randomInt(100000, 999999).toString();
}

// Función para enviar email
async function enviarEmail(to, subject, text) {
  if (!transporter) {
    console.warn("⚠️ Transporter de email no configurado. Email no enviado.");
    return { ok: false, mensaje: "Email no configurado" };
  }
  try {
    await transporter.sendMail({
      from: "tics@pqautoexpert.ec",
      to,
      subject,
      text,
    });
    console.log(`✅ Email enviado a ${to}`);
    return { ok: true };
  } catch (error) {
    console.error("❌ Error enviando email:", error.message, "Code:", error.code);
    return { ok: false, error: error.message };
  }
}

// Función para generar token JWT
function generarToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    jwtConfig.secret,
    { expiresIn: "7d" }
  );
}

/* =====================================================
   ➕ REGISTRO CON CÓDIGO
===================================================== */
exports.registrarUsuario = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({
        ok: false,
        mensaje: "name, email y password son obligatorios"
      });
    }

    const [existe] = await db.query(
      `SELECT id FROM users WHERE email = ? LIMIT 1`,
      [email]
    );

    if (existe.length > 0) {
      return res.status(409).json({
        ok: false,
        mensaje: "El usuario ya existe"
      });
    }

    const code = generarCodigo();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos

    // Guardar código en DB (asumiendo tabla verification_codes)
    await db.query(
      `INSERT INTO verification_codes (email, code, type, expires_at) VALUES (?, ?, 'register', ?)`,
      [email, code, expiresAt]
    );

    // Enviar email
    const emailResult = await enviarEmail(
      email,
      "Código de verificación - Registro",
      `Tu código de verificación es: ${code}. Expira en 10 minutos.`
    );

    res.json({
      ok: true,
      mensaje: "Código de verificación enviado a tu email",
      code: code, // SOLO PARA PRUEBAS - QUITAR LUEGO
      emailStatus: emailResult.ok ? "enviado" : "fallo"
    });

  } catch (error) {
    console.error("❌ Error registrarUsuario:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al registrar usuario"
    });
  }
};

/* =====================================================
   ✅ VERIFICAR CÓDIGO DE REGISTRO
===================================================== */
exports.verificarRegistro = async (req, res) => {
  try {
    const { email, code, name, password } = req.body;

    if (!email || !code || !name || !password) {
      return res.status(400).json({
        ok: false,
        mensaje: "Todos los campos son obligatorios"
      });
    }

    const [codes] = await db.query(
      `SELECT * FROM verification_codes WHERE email = ? AND code = ? AND type = 'register' AND expires_at > NOW() LIMIT 1`,
      [email, code]
    );

    if (codes.length === 0) {
      return res.status(400).json({
        ok: false,
        mensaje: "Código inválido o expirado"
      });
    }

    const hash = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      `INSERT INTO users (name, email, password, provider, role, status) VALUES (?, ?, ?, 'local', 'user', 'active')`,
      [name, email, hash]
    );

    await db.query(
      `INSERT INTO wallets (user_id, balance) VALUES (?, 0)`,
      [result.insertId]
    );

    // Eliminar código usado
    await db.query(
      `DELETE FROM verification_codes WHERE email = ? AND type = 'register'`,
      [email]
    );

    const token = generarToken({ id: result.insertId, email, role: 'user' });

    res.status(201).json({
      ok: true,
      mensaje: "Usuario registrado correctamente",
      token
    });

  } catch (error) {
    console.error("❌ Error verificarRegistro:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al verificar registro"
    });
  }
};

/* =====================================================
   🔐 LOGIN CON EMAIL Y PASSWORD (MULTI-ROL)
===================================================== */
exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        ok: false,
        mensaje: "Email y password son obligatorios"
      });
    }

    const [users] = await db.query(
      `SELECT * FROM users WHERE email = ? LIMIT 1`,
      [email]
    );

    if (users.length === 0) {
      return res.status(404).json({
        ok: false,
        mensaje: "Usuario no encontrado"
      });
    }

    const user = users[0];

    if (user.provider !== "local") {
      return res.status(400).json({
        ok: false,
        mensaje: "Usuario registrado con login social. Use login social en su lugar."
      });
    }

    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      return res.status(401).json({
        ok: false,
        mensaje: "Contraseña incorrecta"
      });
    }

    const token = generarToken(user);

    res.json({
      ok: true,
      mensaje: "Login exitoso",
      token,
      role: user.role
    });

  } catch (error) {
    console.error("❌ Error login:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error en login"
    });
  }
};

/* =====================================================
   🔑 OLVIDÉ CONTRASEÑA
===================================================== */
exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({
        ok: false,
        mensaje: "Email es obligatorio"
      });
    }

    const [users] = await db.query(
      `SELECT * FROM users WHERE email = ? LIMIT 1`,
      [email]
    );

    if (users.length === 0) {
      return res.status(404).json({
        ok: false,
        mensaje: "Usuario no encontrado"
      });
    }

    const code = generarCodigo();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.query(
      `INSERT INTO verification_codes (email, code, type, expires_at) VALUES (?, ?, 'reset', ?)`,
      [email, code, expiresAt]
    );

    const emailResult = await enviarEmail(
      email,
      "Código para resetear contraseña",
      `Tu código para resetear contraseña es: ${code}. Expira en 10 minutos.`
    );

    res.json({
      ok: true,
      mensaje: "Código de reseteo enviado a tu email",
      code: code, // SOLO PARA PRUEBAS - QUITAR LUEGO
      emailStatus: emailResult.ok ? "enviado" : "fallo"
    });

  } catch (error) {
    console.error("❌ Error forgotPassword:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error en forgot password"
    });
  }
};

/* =====================================================
   🔄 RESETEAR CONTRASEÑA
===================================================== */
exports.resetPassword = async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;

    if (!email || !code || !newPassword) {
      return res.status(400).json({
        ok: false,
        mensaje: "Todos los campos son obligatorios"
      });
    }

    const [codes] = await db.query(
      `SELECT * FROM verification_codes WHERE email = ? AND code = ? AND type = 'reset' AND expires_at > NOW() LIMIT 1`,
      [email, code]
    );

    if (codes.length === 0) {
      return res.status(400).json({
        ok: false,
        mensaje: "Código inválido o expirado"
      });
    }

    const hash = await bcrypt.hash(newPassword, 10);

    await db.query(
      `UPDATE users SET password = ? WHERE email = ?`,
      [hash, email]
    );

    // Eliminar código usado
    await db.query(
      `DELETE FROM verification_codes WHERE email = ? AND type = 'reset'`,
      [email]
    );

    res.json({
      ok: true,
      mensaje: "Contraseña reseteada correctamente"
    });

  } catch (error) {
    console.error("❌ Error resetPassword:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al resetear contraseña"
    });
  }
};

/* =====================================================
   🔐 CREAR ADMIN (TEMPORAL)
===================================================== */
exports.crearAdmin = async (req, res) => {
  try {
    const { secret_key, name, email, password } = req.body;

    // 🔒 CLAVE DE SEGURIDAD
    if (secret_key !== "CLAVE_SUPER_ADMIN_2026") {
      return res.status(403).json({
        ok: false,
        mensaje: "Acceso no autorizado"
      });
    }

    // Verificar si ya existe un admin
    const [admins] = await db.query(
      `SELECT id FROM users WHERE role = 'admin' LIMIT 1`
    );

    if (admins.length > 0) {
      return res.status(400).json({
        ok: false,
        mensaje: "Ya existe un administrador"
      });
    }

    const hash = await bcrypt.hash(password, 10);

    const [result] = await db.query(
      `INSERT INTO users (
        name,
        email,
        password,
        provider,
        role,
        status
      ) VALUES (?, ?, ?, 'local', 'admin', 'active')`,
      [name, email, hash]
    );

    await db.query(
      `INSERT INTO wallets (user_id, balance) VALUES (?, 0)`,
      [result.insertId]
    );

    res.json({
      ok: true,
      mensaje: "Administrador creado correctamente"
    });

  } catch (error) {
    console.error("❌ Error crearAdmin:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al crear admin"
    });
  }
};

/* =====================================================
   👥 LISTAR USUARIOS (ADMIN)
===================================================== */
exports.listarUsuariosAdmin = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         u.status,
         u.created_at,
         COALESCE(w.balance, 0) AS balance,
         COALESCE(w.currency, 'USD') AS currency,
         (
           SELECT COUNT(*)
           FROM recharges r
           WHERE r.user_id = u.id AND r.status = 'pending'
         ) AS pending_recharges,
         (
           SELECT COUNT(*)
           FROM recharges r
           WHERE r.user_id = u.id
         ) AS total_recharges,
         (
           SELECT COUNT(*)
           FROM queries q
           WHERE q.user_id = u.id
         ) AS total_queries
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       ORDER BY CASE WHEN u.role = 'admin' THEN 0 ELSE 1 END, u.created_at DESC`
    );

    res.json({
      ok: true,
      data: rows
    });
  } catch (error) {
    console.error('❌ Error listarUsuariosAdmin:', error);
    res.status(500).json({
      ok: false,
      mensaje: 'Error al listar usuarios'
    });
  }
};
