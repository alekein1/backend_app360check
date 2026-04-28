const db = require("../db/db");

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

function buildPublicFileUrl(req, filePath) {
  if (!filePath) {
    return null;
  }

  if (/^https?:\/\//i.test(filePath)) {
    return filePath;
  }

  return `${req.protocol}://${req.get("host")}${filePath}`;
}

function mapRechargeRow(req, row) {
  return {
    id: row.id,
    user_id: row.user_id,
    amount: formatMoney(row.amount),
    method: row.method,
    voucher_url: row.voucher_url,
    voucher_full_url: buildPublicFileUrl(req, row.voucher_url),
    reference_number: row.reference_number,
    notes: row.notes,
    status: row.status,
    approved_by: row.approved_by,
    approved_by_name: row.approved_by_name || null,
    approved_at: row.approved_at,
    rejection_reason: row.rejection_reason,
    created_at: row.created_at,
    updated_at: row.updated_at,
    user: {
      id: row.user_id,
      name: row.user_name,
      email: row.user_email
    },
    wallet: {
      balance: formatMoney(row.current_balance),
      currency: row.wallet_currency || "USD"
    }
  };
}

const adminRechargeSelect = `
  SELECT
    r.id,
    r.user_id,
    r.amount,
    r.method,
    r.voucher_url,
    r.reference_number,
    r.notes,
    r.status,
    r.approved_by,
    r.approved_at,
    r.rejection_reason,
    r.created_at,
    r.updated_at,
    u.name AS user_name,
    u.email AS user_email,
    COALESCE(w.balance, 0) AS current_balance,
    COALESCE(w.currency, 'USD') AS wallet_currency,
    admin.name AS approved_by_name
  FROM recharges r
  INNER JOIN users u ON u.id = r.user_id
  LEFT JOIN wallets w ON w.user_id = r.user_id
  LEFT JOIN users admin ON admin.id = r.approved_by
`;

exports.listarRecargasAdminWeb = async (req, res) => {
  try {
    const status = String(req.query.status || "pending").toLowerCase();
    const allowedStatuses = new Set(["pending", "approved", "rejected", "all"]);

    if (!allowedStatuses.has(status)) {
      return res.status(400).json({
        ok: false,
        mensaje: "Estado no valido"
      });
    }

    const params = [];
    let sql = adminRechargeSelect;

    if (status !== "all") {
      sql += " WHERE r.status = ?";
      params.push(status);
    }

    sql += " ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC";

    const [rows] = await db.query(sql, params);

    res.json({
      ok: true,
      filtro: status,
      data: rows.map((row) => mapRechargeRow(req, row))
    });
  } catch (error) {
    console.error("Error listarRecargasAdminWeb:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al obtener recargas para el modulo web"
    });
  }
};

exports.obtenerDetalleRecargaAdminWeb = async (req, res) => {
  try {
    const { id } = req.params;

    const [[row]] = await db.query(
      `${adminRechargeSelect} WHERE r.id = ? LIMIT 1`,
      [id]
    );

    if (!row) {
      return res.status(404).json({
        ok: false,
        mensaje: "Recarga no encontrada"
      });
    }

    res.json({
      ok: true,
      data: mapRechargeRow(req, row)
    });
  } catch (error) {
    console.error("Error obtenerDetalleRecargaAdminWeb:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al obtener la recarga"
    });
  }
};

exports.aprobarRecargaAdminWeb = async (req, res) => {
  const adminId = req.user?.id;
  const { id } = req.params;
  let connection;

  if (!adminId) {
    return res.status(401).json({
      ok: false,
      mensaje: "No autorizado"
    });
  }

  try {
    connection = await db.getConnection();
    await connection.beginTransaction();

    const [[recarga]] = await connection.query(
      "SELECT * FROM recharges WHERE id = ? FOR UPDATE",
      [id]
    );

    if (!recarga) {
      await connection.rollback();
      return res.status(404).json({
        ok: false,
        mensaje: "Recarga no encontrada"
      });
    }

    if (recarga.status !== "pending") {
      await connection.rollback();
      return res.status(400).json({
        ok: false,
        mensaje: "La recarga ya fue procesada"
      });
    }

    let [[wallet]] = await connection.query(
      "SELECT * FROM wallets WHERE user_id = ? FOR UPDATE",
      [recarga.user_id]
    );

    if (!wallet) {
      await connection.query(
        "INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, 'USD')",
        [recarga.user_id]
      );

      [[wallet]] = await connection.query(
        "SELECT * FROM wallets WHERE user_id = ? FOR UPDATE",
        [recarga.user_id]
      );
    }

    const amount = Number(recarga.amount || 0);
    const balanceBefore = Number(wallet.balance || 0);
    const balanceAfter = balanceBefore + amount;

    await connection.query(
      `UPDATE recharges
       SET status = 'approved',
           approved_by = ?,
           approved_at = NOW(),
           updated_at = NOW()
       WHERE id = ?`,
      [adminId, id]
    );

    await connection.query(
      `UPDATE wallets
       SET balance = ?,
           updated_at = NOW()
       WHERE user_id = ?`,
      [formatMoney(balanceAfter), recarga.user_id]
    );

    await connection.query(
      `INSERT INTO transactions
       (user_id, type, category, amount, balance_before, balance_after, reference_type, reference_id, description, created_by, created_at)
       VALUES (?, 'credit', 'recharge', ?, ?, ?, 'recharge', ?, ?, ?, NOW())`,
      [
        recarga.user_id,
        formatMoney(amount),
        formatMoney(balanceBefore),
        formatMoney(balanceAfter),
        recarga.id,
        `Recarga aprobada #${recarga.id}`,
        adminId
      ]
    );

    const [[updatedRow]] = await connection.query(
      `${adminRechargeSelect} WHERE r.id = ? LIMIT 1`,
      [id]
    );

    await connection.commit();

    res.json({
      ok: true,
      mensaje: "Recarga aprobada y saldo actualizado",
      data: mapRechargeRow(req, updatedRow)
    });
  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("Error aprobarRecargaAdminWeb:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al aprobar la recarga"
    });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};

exports.obtenerMiSaldoWeb = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        ok: false,
        mensaje: "No autorizado"
      });
    }

    const [[user]] = await db.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         COALESCE(w.balance, 0) AS balance,
         COALESCE(w.currency, 'USD') AS currency
       FROM users u
       LEFT JOIN wallets w ON w.user_id = u.id
       WHERE u.id = ?
       LIMIT 1`,
      [userId]
    );

    if (!user) {
      return res.status(404).json({
        ok: false,
        mensaje: "Usuario no encontrado"
      });
    }

    const [[pending]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM recharges
       WHERE user_id = ? AND status = 'pending'`,
      [userId]
    );

    res.json({
      ok: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        balance: formatMoney(user.balance),
        currency: user.currency || "USD",
        pending_recharges: Number(pending?.total || 0)
      }
    });
  } catch (error) {
    console.error("Error obtenerMiSaldoWeb:", error);
    res.status(500).json({
      ok: false,
      mensaje: "Error al obtener el saldo"
    });
  }
};
