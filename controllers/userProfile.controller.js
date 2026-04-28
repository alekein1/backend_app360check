const db = require("../db/db");
const fs = require("fs");
const path = require("path");

function buildUploadFilePath(publicPath) {
  if (!publicPath || typeof publicPath !== "string") {
    return null;
  }

  return path.join(__dirname, "../uploads", path.basename(publicPath));
}

function removeUploadedFiles(filePaths = []) {
  const uniquePaths = [...new Set(filePaths.filter(Boolean))];

  for (const filePath of uniquePaths) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (error) {
      console.warn("No se pudo eliminar archivo asociado a la cuenta:", filePath, error.message);
    }
  }
}

/* =====================================================
   👁️ OBTENER PERFIL
===================================================== */
exports.obtenerPerfil = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ ok: false, mensaje: "No autorizado" });
    }

    const [[user]] = await db.query(
      `SELECT id, name, email, role, created_at 
       FROM users WHERE id = ?`,
      [userId]
    );

    if (!user) {
      return res.status(404).json({ ok: false, mensaje: "Usuario no encontrado" });
    }

    let [profile] = await db.query(
      `SELECT phone, country, province, city, photo_url 
       FROM user_profiles 
       WHERE user_id = ? LIMIT 1`,
      [userId]
    );

    if (profile.length === 0) {
      await db.query(
        `INSERT INTO user_profiles 
        (user_id, phone, country, province, city, photo_url, created_at, updated_at)
        VALUES (?, NULL, NULL, NULL, NULL, NULL, NOW(), NOW())`,
        [userId]
      );

      profile = [{
        phone: null,
        country: null,
        province: null,
        city: null,
        photo_url: null
      }];
    }

    res.json({
      ok: true,
      data: {
        ...user,
        ...profile[0]
      }
    });

  } catch (error) {
    console.error("❌ Error obtenerPerfil:", error);
    res.status(500).json({ ok: false, mensaje: "Error al obtener perfil" });
  }
};

/* =====================================================
   ✏️ ACTUALIZAR PERFIL
===================================================== */
exports.actualizarPerfil = async (req, res) => {
  try {
    const userId = req.user?.id;
    const { name, email, phone, country, province, city } = req.body;

    if (!userId) {
      return res.status(401).json({ ok: false, mensaje: "No autorizado" });
    }

    const [[user]] = await db.query(
      `SELECT * FROM users WHERE id = ?`,
      [userId]
    );

    if (!user) {
      return res.status(404).json({ ok: false, mensaje: "Usuario no encontrado" });
    }

    // Validar email único
    if (email) {
      const [[existe]] = await db.query(
        `SELECT id FROM users WHERE email = ? AND id != ?`,
        [email, userId]
      );

      if (existe) {
        return res.status(409).json({
          ok: false,
          mensaje: "El email ya está en uso"
        });
      }
    }

    // Actualizar usuario
    await db.query(
      `UPDATE users 
       SET name = ?, email = ?
       WHERE id = ?`,
      [
        name || user.name,
        email || user.email,
        userId
      ]
    );

    // Ver perfil
    const [profile] = await db.query(
      `SELECT id FROM user_profiles WHERE user_id = ? LIMIT 1`,
      [userId]
    );

    if (profile.length === 0) {
      await db.query(
        `INSERT INTO user_profiles 
        (user_id, phone, country, province, city, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
        [userId, phone, country, province, city]
      );
    } else {
      await db.query(
        `UPDATE user_profiles 
         SET phone = ?, country = ?, province = ?, city = ?, updated_at = NOW()
         WHERE user_id = ?`,
        [phone, country, province, city, userId]
      );
    }

    res.json({
      ok: true,
      mensaje: "Perfil actualizado"
    });

  } catch (error) {
    console.error("❌ Error actualizarPerfil:", error);
    res.status(500).json({ ok: false, mensaje: "Error al actualizar perfil" });
  }
};

/* =====================================================
   📸 SUBIR FOTO PERFIL (TU LÓGICA REAL)
===================================================== */
exports.subirFotoPerfil = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ ok: false, mensaje: "No autorizado" });
    }

    if (!req.file) {
      return res.status(400).json({ ok: false, mensaje: "No se subió imagen" });
    }

    const photoPath = `/uploads/${req.file.filename}`;

    const [profile] = await db.query(
      `SELECT photo_url FROM user_profiles WHERE user_id = ? LIMIT 1`,
      [userId]
    );

    // 🔥 eliminar anterior
    if (profile.length > 0 && profile[0].photo_url) {
      const oldFilename = path.basename(profile[0].photo_url);
      const oldPath = path.join(__dirname, "../uploads", oldFilename);

      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    if (profile.length === 0) {
      await db.query(
        `INSERT INTO user_profiles 
        (user_id, photo_url, created_at, updated_at)
        VALUES (?, ?, NOW(), NOW())`,
        [userId, photoPath]
      );
    } else {
      await db.query(
        `UPDATE user_profiles 
         SET photo_url = ?, updated_at = NOW()
         WHERE user_id = ?`,
        [photoPath, userId]
      );
    }

    res.json({
      ok: true,
      mensaje: "Foto actualizada",
      photo_url: photoPath
    });

  } catch (error) {
    console.error("❌ Error subirFotoPerfil:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al subir foto"
    });
  }
};
/* =====================================================
   ELIMINAR CUENTA
===================================================== */
exports.eliminarCuenta = async (req, res) => {
  const userId = req.user?.id;

  if (!userId) {
    return res.status(401).json({ ok: false, mensaje: "No autorizado" });
  }

  let connection;
  const filesToDelete = [];

  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [[user]] = await connection.query(
      `SELECT id, email FROM users WHERE id = ? LIMIT 1`,
      [userId]
    );

    if (!user) {
      await connection.rollback();
      return res.status(404).json({ ok: false, mensaje: "Usuario no encontrado" });
    }

    const [profiles] = await connection.query(
      `SELECT photo_url FROM user_profiles WHERE user_id = ? AND photo_url IS NOT NULL`,
      [userId]
    );

    const [recharges] = await connection.query(
      `SELECT voucher_url FROM recharges WHERE user_id = ? AND voucher_url IS NOT NULL`,
      [userId]
    );

    for (const row of profiles) {
      filesToDelete.push(buildUploadFilePath(row.photo_url));
    }

    for (const row of recharges) {
      filesToDelete.push(buildUploadFilePath(row.voucher_url));
    }

    await connection.query(
      `DELETE FROM access_logs WHERE user_id = ?`,
      [userId]
    );

    await connection.query(
      `DELETE FROM verification_codes WHERE email = ?`,
      [user.email]
    );

    await connection.query(
      `DELETE FROM users WHERE id = ?`,
      [userId]
    );

    await connection.commit();

    removeUploadedFiles(filesToDelete);

    if (req.session) {
      req.session.destroy((sessionError) => {
        if (sessionError) {
          console.warn("No se pudo destruir la sesión al eliminar la cuenta:", sessionError.message);
        }
      });
    }

    res.clearCookie("auto360_session");

    return res.json({
      ok: true,
      mensaje: "Tu cuenta y los datos asociados se eliminaron correctamente."
    });
  } catch (error) {
    if (connection) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error("Error rollback eliminarCuenta:", rollbackError);
      }
    }

    console.error("Error eliminarCuenta:", error);
    return res.status(500).json({
      ok: false,
      mensaje: "No se pudo eliminar la cuenta"
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};
