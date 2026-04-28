const db = require("../db/db");
const fs = require("fs");
const path = require("path");

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

/* =====================================================
   🟢 CREAR RECARGA (USUARIO)
===================================================== */
exports.crearRecarga = async (req, res) => {
  try {
    const userId = req.user?.id;
    const { amount, method, reference_number, notes } = req.body;

    if (!userId) {
      return res.status(401).json({ ok: false, mensaje: "No autorizado" });
    }

    if (!amount || amount <= 0) {
      return res.status(400).json({ ok: false, mensaje: "Monto inválido" });
    }

    if (!req.file) {
      return res.status(400).json({ ok: false, mensaje: "Debe subir comprobante" });
    }

    const voucherPath = `/uploads/${req.file.filename}`;

    await db.query(
      `INSERT INTO recharges 
      (user_id, amount, method, voucher_url, reference_number, notes, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', NOW(), NOW())`,
      [
        userId,
        amount,
        method || "transfer",
        voucherPath,
        reference_number || null,
        notes || null
      ]
    );

    res.json({
      ok: true,
      mensaje: "Recarga enviada, esperando aprobación"
    });

  } catch (error) {
    console.error("❌ Error crearRecarga:", error);
    res.status(500).json({ ok: false, mensaje: "Error al crear recarga" });
  }
};


/* =====================================================
   📋 MIS RECARGAS (USUARIO)
===================================================== */
exports.misRecargas = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ ok: false, mensaje: "No autorizado" });
    }

    const [rows] = await db.query(
      `SELECT * FROM recharges 
       WHERE user_id = ? 
       ORDER BY id DESC`,
      [userId]
    );

    const [[wallet]] = await db.query(
      `SELECT balance, currency
       FROM wallets
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    );

    res.json({
      ok: true,
      wallet: {
        balance: formatMoney(wallet?.balance),
        currency: wallet?.currency || "USD"
      },
      data: rows
    });

  } catch (error) {
    console.error("❌ Error misRecargas:", error);
    res.status(500).json({ ok: false });
  }
};


/* =====================================================
   🛠️ LISTAR PENDIENTES (ADMIN)
===================================================== */
exports.listarPendientes = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT r.*, u.name, u.email 
       FROM recharges r
       INNER JOIN users u ON u.id = r.user_id
       WHERE r.status = 'pending'
       ORDER BY r.id DESC`
    );

    res.json({ ok: true, data: rows });

  } catch (error) {
    console.error("❌ Error listarPendientes:", error);
    res.status(500).json({ ok: false });
  }
};


/* =====================================================
   ✅ APROBAR RECARGA (ADMIN)
===================================================== */
exports.aprobarRecarga = async (req, res) => {
  let connection;

  try {
    const adminId = req.user?.id;
    const { id } = req.params;

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [[recarga]] = await connection.query(
      `SELECT * FROM recharges WHERE id = ? FOR UPDATE`,
      [id]
    );

    if (!recarga) {
      await connection.rollback();
      return res.status(404).json({ ok: false, mensaje: "Recarga no encontrada" });
    }

    if (recarga.status !== "pending") {
      await connection.rollback();
      return res.status(400).json({ ok: false, mensaje: "Ya fue procesada" });
    }

    let [[wallet]] = await connection.query(
      `SELECT * FROM wallets WHERE user_id = ? FOR UPDATE`,
      [recarga.user_id]
    );

    if (!wallet) {
      await connection.query(
        `INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, 'USD')`,
        [recarga.user_id]
      );

      [[wallet]] = await connection.query(
        `SELECT * FROM wallets WHERE user_id = ? FOR UPDATE`,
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
       SET balance = ?, updated_at = NOW()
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

    await connection.commit();

    res.json({
      ok: true,
      mensaje: "Recarga aprobada y saldo actualizado",
      wallet: {
        balance: formatMoney(balanceAfter),
        currency: wallet.currency || "USD"
      }
    });

  } catch (error) {
    if (connection) {
      await connection.rollback();
    }

    console.error("❌ Error aprobarRecarga:", error);
    res.status(500).json({ ok: false });
  } finally {
    if (connection) {
      connection.release();
    }
  }
};


/* =====================================================
   ❌ RECHAZAR RECARGA (ADMIN)
===================================================== */
exports.rechazarRecarga = async (req, res) => {
  try {
    const adminId = req.user?.id;
    const { id } = req.params;
    const { reason } = req.body;

    const [[recarga]] = await db.query(
      `SELECT * FROM recharges WHERE id = ?`,
      [id]
    );

    if (!recarga) {
      return res.status(404).json({ ok: false, mensaje: "Recarga no encontrada" });
    }

    if (recarga.status !== "pending") {
      return res.status(400).json({ ok: false, mensaje: "Ya fue procesada" });
    }

    await db.query(
      `UPDATE recharges 
       SET status = 'rejected',
           approved_by = ?,
           rejection_reason = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [adminId, reason || "Sin motivo", id]
    );

    res.json({
      ok: true,
      mensaje: "Recarga rechazada"
    });

  } catch (error) {
    console.error("❌ Error rechazarRecarga:", error);
    res.status(500).json({ ok: false });
  }
};
