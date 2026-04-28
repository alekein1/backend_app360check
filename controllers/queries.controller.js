const db = require("../db/db");
const {
  QUERY_COST,
  isValidCedula,
  maskCedula,
  maskName,
  normalizeCedula,
  normalizePlate,
  runCedulaQuery,
  runPlateQuery,
  toTwoDecimals
} = require("../services/vehicleProviders.service");

function parseBooleanInput(value) {
  if (value === true || value === 1) {
    return true;
  }

  if (typeof value === "string") {
    return ["true", "1", "yes", "si"].includes(value.trim().toLowerCase());
  }

  return false;
}

function getClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];
  const rawIp = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : String(forwardedFor || req.ip || "").split(",")[0].trim();

  return rawIp.replace("::ffff:", "") || null;
}

function getUserAgent(req) {
  return req.headers["user-agent"] || null;
}

function joinWarnings(warnings = []) {
  return warnings
    .map((warning) => warning.message)
    .filter(Boolean)
    .join(" | ")
    .slice(0, 255) || null;
}

function toJson(value) {
  return JSON.stringify(value ?? null);
}

function safeParseJson(value) {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value === "object") {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function buildBillingPayload({
  amount,
  balanceBefore,
  balanceAfter,
  charged = true,
  refunded = false,
  currency = "USD"
}) {
  return {
    charged,
    refunded,
    amount: toTwoDecimals(amount),
    currency,
    balance_before: toTwoDecimals(balanceBefore),
    balance_after: toTwoDecimals(balanceAfter)
  };
}

function getNormalizedSearchValue(searchType, body) {
  if (searchType === "plate") {
    return normalizePlate(body.placa);
  }

  return normalizeCedula(body.cedula);
}

async function getOrCreateWalletForUpdate(connection, userId) {
  let [[wallet]] = await connection.query(
    "SELECT * FROM wallets WHERE user_id = ? FOR UPDATE",
    [userId]
  );

  if (!wallet) {
    await connection.query(
      "INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, 'USD')",
      [userId]
    );

    [[wallet]] = await connection.query(
      "SELECT * FROM wallets WHERE user_id = ? FOR UPDATE",
      [userId]
    );
  }

  return wallet;
}

function buildPlateScalarFields(normalizedResult) {
  const vehiculo = normalizedResult?.vehiculo || {};
  const sri = normalizedResult?.sri || {};
  const datosMatricula = normalizedResult?.datos_matricula || {};
  const rubros = Array.isArray(normalizedResult?.rubros) ? normalizedResult.rubros : [];
  const totalDebt = Number(
    sri.total_deuda ||
      sri.totalDeuda ||
      datosMatricula.total ||
      0
  );
  const debtItems = Array.isArray(datosMatricula.deudas) ? datosMatricula.deudas : [];
  const legal =
    normalizedResult?.restricciones ||
    normalizedResult?.resumen?.legal_restricciones ||
    {};
  const ownerName =
    normalizedResult?.propietario?.nombres ||
    normalizedResult?.propietario?.actual?.nombres ||
    normalizedResult?.propietario?.registrado_sri?.nombres ||
    null;
  const ownerCedula =
    normalizedResult?.propietario?.cedula ||
    normalizedResult?.propietario?.actual?.cedula ||
    normalizedResult?.propietario?.actual?.identificacion ||
    normalizedResult?.propietario?.registrado_sri?.cedula ||
    normalizedResult?.propietario?.registrado_sri?.identificacion ||
    null;

  return {
    brand: vehiculo.marca || datosMatricula.marca || null,
    model: vehiculo.modelo || datosMatricula.modelo || null,
    year_vehicle:
      Number(
        vehiculo.anio ||
          vehiculo.anio_modelo ||
          vehiculo.anioModelo ||
          datosMatricula.anioModelo ||
          0
      ) || null,
    plate: normalizedResult?.placa || null,
    chassis: vehiculo.chasis || vehiculo.numero_chasis || null,
    engine: vehiculo.motor || vehiculo.numero_motor || null,
    cylinder_capacity:
      String(
        vehiculo.cilindraje ||
          datosMatricula.cilindraje ||
          ""
      ).trim() || null,
    vehicle_type: vehiculo.clase || datosMatricula.clase || null,
    service_type: vehiculo.servicio || datosMatricula.servicio || null,
    color: vehiculo.color || null,
    country:
      vehiculo.paisFabricacion ||
      vehiculo.paisOrigen ||
      vehiculo.pais_fabricacion ||
      datosMatricula.paisFabricacion ||
      null,
    is_stolen:
      String(legal.vehiculo_robado || "").toUpperCase() === "SI" ? 1 : 0,
    has_debts: totalDebt > 0 || rubros.length > 0 || debtItems.length > 0 ? 1 : 0,
    total_debt: toTwoDecimals(totalDebt),
    last_paid_year:
      Number(datosMatricula.anioUltimoPago || sri.anioUltimoPago || 0) || null,
    exoneration_status:
      sri.estadoExoneracion ||
      sri.exoneration_status ||
      sri.estado_exoneracion ||
      null,
    owner_masked: maskName(ownerName),
    owner_id_masked: maskCedula(ownerCedula),
    raw_summary_json: toJson(normalizedResult?.resumen || {})
  };
}

async function reserveQueryCharge({
  userId,
  searchType,
  plate = null,
  cedula = null,
  req
}) {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const wallet = await getOrCreateWalletForUpdate(connection, userId);
    const balanceBefore = Number(wallet.balance || 0);
    const amount = Number(QUERY_COST);

    if (balanceBefore < amount) {
      await connection.rollback();

      return {
        ok: false,
        statusCode: 402,
        payload: {
          ok: false,
          mensaje: "Saldo insuficiente",
          wallet: {
            balance: toTwoDecimals(balanceBefore),
            currency: wallet.currency || "USD"
          },
          costo_consulta: toTwoDecimals(amount)
        }
      };
    }

    const [consentResult] = await connection.query(
      `INSERT INTO user_consents
       (user_id, consent_type, accepted, ip_address, user_agent, accepted_at)
       VALUES (?, 'vehicle_query_authorization', 1, ?, ?, NOW())`,
      [userId, getClientIp(req), getUserAgent(req)]
    );

    const balanceAfter = balanceBefore - amount;

    const [queryResult] = await connection.query(
      `INSERT INTO queries
       (user_id, plate, cedula, query_type, search_type, status, cost, charged_amount, consent_id, found)
       VALUES (?, ?, ?, 'vehicle_report', ?, 'pending', ?, ?, ?, 0)`,
      [
        userId,
        plate,
        cedula,
        searchType,
        toTwoDecimals(amount),
        toTwoDecimals(amount),
        consentResult.insertId
      ]
    );

    await connection.query(
      `UPDATE wallets
       SET balance = ?, updated_at = NOW()
       WHERE user_id = ?`,
      [toTwoDecimals(balanceAfter), userId]
    );

    await connection.query(
      `INSERT INTO transactions
       (user_id, type, category, amount, balance_before, balance_after, reference_type, reference_id, description, created_by, created_at)
       VALUES (?, 'debit', 'query', ?, ?, ?, 'query', ?, ?, ?, NOW())`,
      [
        userId,
        toTwoDecimals(amount),
        toTwoDecimals(balanceBefore),
        toTwoDecimals(balanceAfter),
        queryResult.insertId,
        `Consulta ${searchType === "plate" ? "por placa" : "por cédula"}`,
        userId
      ]
    );

    await connection.commit();

    return {
      ok: true,
      queryId: queryResult.insertId,
      consentId: consentResult.insertId,
      wallet: {
        balanceBefore,
        balanceAfter,
        currency: wallet.currency || "USD"
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function persistSuccessfulQuery({
  queryId,
  providerResult
}) {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    await connection.query(
      `UPDATE queries
       SET status = 'success',
           api_provider = ?,
           response_time_ms = ?,
           error_message = ?,
           sources_used = ?,
           found = ?,
           updated_at = NOW()
       WHERE id = ?`,
      [
        providerResult.apiProvider,
        providerResult.responseTimeMs,
        joinWarnings(providerResult.warnings),
        toJson(providerResult.sourcesUsed),
        providerResult.normalized?.found ? 1 : 0,
        queryId
      ]
    );

    const normalized = providerResult.normalized || {};
    const scalarFields =
      normalized.search_type === "plate" ? buildPlateScalarFields(normalized) : {};

    await connection.query(
      `INSERT INTO query_results
       (query_id, brand, model, year_vehicle, plate, chassis, engine, cylinder_capacity, vehicle_type, service_type, color, country, is_stolen, has_debts, total_debt, last_paid_year, exoneration_status, owner_masked, owner_id_masked, raw_summary_json, normalized_result_json, raw_sources_json, person_json, vehicles_json, phones_json, warnings_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
       ON DUPLICATE KEY UPDATE
         brand = VALUES(brand),
         model = VALUES(model),
         year_vehicle = VALUES(year_vehicle),
         plate = VALUES(plate),
         chassis = VALUES(chassis),
         engine = VALUES(engine),
         cylinder_capacity = VALUES(cylinder_capacity),
         vehicle_type = VALUES(vehicle_type),
         service_type = VALUES(service_type),
         color = VALUES(color),
         country = VALUES(country),
         is_stolen = VALUES(is_stolen),
         has_debts = VALUES(has_debts),
         total_debt = VALUES(total_debt),
         last_paid_year = VALUES(last_paid_year),
         exoneration_status = VALUES(exoneration_status),
         owner_masked = VALUES(owner_masked),
         owner_id_masked = VALUES(owner_id_masked),
         raw_summary_json = VALUES(raw_summary_json),
         normalized_result_json = VALUES(normalized_result_json),
         raw_sources_json = VALUES(raw_sources_json),
         person_json = VALUES(person_json),
         vehicles_json = VALUES(vehicles_json),
         phones_json = VALUES(phones_json),
         warnings_json = VALUES(warnings_json),
         updated_at = NOW()`,
      [
        queryId,
        scalarFields.brand || null,
        scalarFields.model || null,
        scalarFields.year_vehicle || null,
        scalarFields.plate || null,
        scalarFields.chassis || null,
        scalarFields.engine || null,
        scalarFields.cylinder_capacity || null,
        scalarFields.vehicle_type || null,
        scalarFields.service_type || null,
        scalarFields.color || null,
        scalarFields.country || null,
        scalarFields.is_stolen || 0,
        scalarFields.has_debts || 0,
        scalarFields.total_debt || "0.00",
        scalarFields.last_paid_year || null,
        scalarFields.exoneration_status || null,
        scalarFields.owner_masked || null,
        scalarFields.owner_id_masked || null,
        scalarFields.raw_summary_json || toJson(normalized?.resumen || normalized?.resumen_general || {}),
        toJson(normalized),
        toJson(providerResult.raw),
        toJson(normalized.persona || normalized.propietario || null),
        toJson(normalized.vehiculos || (normalized.vehiculo ? [normalized.vehiculo] : [])),
        toJson(normalized.telefonos || []),
        toJson(providerResult.warnings || [])
      ]
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function refundFailedQuery({
  queryId,
  userId,
  providerResult,
  walletSnapshot
}) {
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const wallet = await getOrCreateWalletForUpdate(connection, userId);
    const balanceBefore = Number(wallet.balance || 0);
    const refundAmount = Number(QUERY_COST);
    const balanceAfter = balanceBefore + refundAmount;

    await connection.query(
      `UPDATE wallets
       SET balance = ?, updated_at = NOW()
       WHERE user_id = ?`,
      [toTwoDecimals(balanceAfter), userId]
    );

    await connection.query(
      `INSERT INTO transactions
       (user_id, type, category, amount, balance_before, balance_after, reference_type, reference_id, description, created_by, created_at)
       VALUES (?, 'credit', 'refund', ?, ?, ?, 'query', ?, ?, ?, NOW())`,
      [
        userId,
        toTwoDecimals(refundAmount),
        toTwoDecimals(balanceBefore),
        toTwoDecimals(balanceAfter),
        queryId,
        "Reembolso por consulta sin respuesta",
        userId
      ]
    );

    await connection.query(
      `UPDATE queries
       SET status = 'failed',
           api_provider = ?,
           response_time_ms = ?,
           error_message = ?,
           sources_used = ?,
           found = 0,
           updated_at = NOW()
       WHERE id = ?`,
      [
        providerResult.apiProvider,
        providerResult.responseTimeMs,
        joinWarnings(providerResult.warnings) || "Ninguna fuente respondió",
        toJson(providerResult.sourcesUsed || []),
        queryId
      ]
    );

    await connection.commit();

    return {
      balanceBefore: walletSnapshot.balanceBefore,
      balanceAfter,
      currency: wallet.currency || walletSnapshot.currency || "USD"
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

function buildQueryMetadata({
  queryId,
  searchType,
  searchValue,
  providerResult
}) {
  return {
    id: queryId,
    query_type: "vehicle_report",
    search_type: searchType,
    search_value: searchValue,
    source_used: providerResult.sourceUsed,
    sources_used: providerResult.sourcesUsed,
    found: Boolean(providerResult.normalized?.found),
    response_time_ms: providerResult.responseTimeMs
  };
}

async function executeQueryFlow({
  req,
  res,
  searchType,
  providerRunner
}) {
  let reserveResult = null;
  let finalized = false;

  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        ok: false,
        mensaje: "No autorizado"
      });
    }

    if (!parseBooleanInput(req.body.accept_authorization)) {
      return res.status(400).json({
        ok: false,
        mensaje: "Debe aceptar la autorización para consultar la información"
      });
    }

    const normalizedPlate =
      searchType === "plate" ? normalizePlate(req.body.placa) : null;
    const normalizedCedula =
      searchType === "cedula"
        ? normalizeCedula(req.body.cedula)
        : normalizeCedula(req.body.cedula);

    if (searchType === "plate" && !normalizedPlate) {
      return res.status(400).json({
        ok: false,
        mensaje: "La placa es obligatoria"
      });
    }

    if (searchType === "plate" && normalizedCedula && !isValidCedula(normalizedCedula)) {
      return res.status(400).json({
        ok: false,
        mensaje: "La cédula enviada no es válida"
      });
    }

    if (searchType === "cedula" && !isValidCedula(normalizedCedula)) {
      return res.status(400).json({
        ok: false,
        mensaje: "La cédula es inválida"
      });
    }

    reserveResult = await reserveQueryCharge({
      userId,
      searchType,
      plate: normalizedPlate,
      cedula: searchType === "cedula" ? normalizedCedula : normalizedCedula || null,
      req
    });

    if (!reserveResult.ok) {
      return res.status(reserveResult.statusCode).json(reserveResult.payload);
    }

    const providerResult = await providerRunner({
      plate: normalizedPlate,
      cedula: normalizedCedula
    });

    if (!providerResult.billable) {
      const refundInfo = await refundFailedQuery({
        queryId: reserveResult.queryId,
        userId,
        providerResult,
        walletSnapshot: reserveResult.wallet
      });

      finalized = true;

      return res.status(502).json({
        ok: false,
        mensaje: "Ninguna fuente externa respondió",
        query: buildQueryMetadata({
          queryId: reserveResult.queryId,
          searchType,
          searchValue: getNormalizedSearchValue(searchType, req.body),
          providerResult
        }),
        billing: buildBillingPayload({
          amount: QUERY_COST,
          balanceBefore: reserveResult.wallet.balanceBefore,
          balanceAfter: refundInfo.balanceAfter,
          charged: false,
          refunded: true,
          currency: refundInfo.currency
        }),
        warnings: providerResult.warnings
      });
    }

    await persistSuccessfulQuery({
      queryId: reserveResult.queryId,
      providerResult
    });

    finalized = true;

    return res.json({
      ok: true,
      mensaje: "Consulta procesada correctamente",
      query: buildQueryMetadata({
        queryId: reserveResult.queryId,
        searchType,
        searchValue: getNormalizedSearchValue(searchType, req.body),
        providerResult
      }),
      billing: buildBillingPayload({
        amount: QUERY_COST,
        balanceBefore: reserveResult.wallet.balanceBefore,
        balanceAfter: reserveResult.wallet.balanceAfter,
        charged: true,
        refunded: false,
        currency: reserveResult.wallet.currency
      }),
      data: providerResult.normalized,
      raw: providerResult.raw,
      warnings: providerResult.warnings
    });
  } catch (error) {
    if (reserveResult?.ok && !finalized) {
      try {
        await refundFailedQuery({
          queryId: reserveResult.queryId,
          userId: req.user?.id,
          providerResult: {
            apiProvider: searchType,
            responseTimeMs: null,
            sourcesUsed: [],
            warnings: [
              {
                source: "internal_error",
                message: "La consulta falló internamente y se revirtió el cobro"
              }
            ]
          },
          walletSnapshot: reserveResult.wallet
        });
      } catch (refundError) {
        console.error(`Error revirtiendo consulta ${searchType}:`, refundError);
      }
    }

    console.error(`Error ejecutando consulta ${searchType}:`, error);
    return res.status(500).json({
      ok: false,
      mensaje: "Error interno procesando la consulta"
    });
  }
}

exports.consultarPorPlaca = async (req, res) => {
  return executeQueryFlow({
    req,
    res,
    searchType: "plate",
    providerRunner: ({ plate, cedula }) => runPlateQuery({ plate, cedula })
  });
};

exports.consultarPorCedula = async (req, res) => {
  return executeQueryFlow({
    req,
    res,
    searchType: "cedula",
    providerRunner: ({ cedula }) => runCedulaQuery({ cedula })
  });
};

exports.listarMisConsultas = async (req, res) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        ok: false,
        mensaje: "No autorizado"
      });
    }

    const [rows] = await db.query(
      `SELECT
         q.id,
         q.search_type,
         q.plate,
         q.cedula,
         q.status,
         COALESCE(q.charged_amount, q.cost) AS cost,
         q.api_provider,
         q.created_at,
         q.found
       FROM queries q
       WHERE q.user_id = ?
       ORDER BY q.id DESC`,
      [userId]
    );

    return res.json({
      ok: true,
      data: rows.map((row) => ({
        id: row.id,
        search_type: row.search_type,
        placa: row.plate,
        cedula_masked: maskCedula(row.cedula),
        status: row.status,
        cost: toTwoDecimals(row.cost),
        api_provider: row.api_provider,
        created_at: row.created_at,
        found: Boolean(row.found)
      }))
    });
  } catch (error) {
    console.error("Error listarMisConsultas:", error);
    return res.status(500).json({
      ok: false,
      mensaje: "Error obteniendo historial de consultas"
    });
  }
};

exports.obtenerDetalleConsulta = async (req, res) => {
  try {
    const userId = req.user?.id;
    const queryId = Number(req.params.id);

    if (!userId) {
      return res.status(401).json({
        ok: false,
        mensaje: "No autorizado"
      });
    }

    if (!Number.isInteger(queryId) || queryId <= 0) {
      return res.status(400).json({
        ok: false,
        mensaje: "Id de consulta inválido"
      });
    }

    const [[row]] = await db.query(
      `SELECT
         q.id,
         q.user_id,
         q.plate,
         q.cedula,
         q.query_type,
         q.search_type,
         q.status,
         q.cost,
         q.charged_amount,
         q.api_provider,
         q.response_time_ms,
         q.error_message,
         q.sources_used,
         q.found,
         q.created_at,
         q.updated_at,
         qr.normalized_result_json,
         qr.raw_sources_json,
         qr.person_json,
         qr.vehicles_json,
         qr.phones_json,
         qr.warnings_json
       FROM queries q
       LEFT JOIN query_results qr ON qr.query_id = q.id
       WHERE q.id = ? AND q.user_id = ?
       LIMIT 1`,
      [queryId, userId]
    );

    if (!row) {
      return res.status(404).json({
        ok: false,
        mensaje: "Consulta no encontrada"
      });
    }

    const normalizedData = safeParseJson(row.normalized_result_json);
    const rawData = safeParseJson(row.raw_sources_json);
    const warnings = safeParseJson(row.warnings_json) || [];

    return res.json({
      ok: true,
      query: {
        id: row.id,
        query_type: row.query_type,
        search_type: row.search_type,
        placa: row.plate,
        cedula_masked: maskCedula(row.cedula),
        status: row.status,
        api_provider: row.api_provider,
        response_time_ms: row.response_time_ms,
        sources_used: safeParseJson(row.sources_used) || [],
        found: Boolean(row.found),
        created_at: row.created_at,
        updated_at: row.updated_at
      },
      billing: {
        amount: toTwoDecimals(row.charged_amount || row.cost || QUERY_COST),
        charged: row.status === "success",
        refunded: row.status === "failed"
      },
      data: normalizedData,
      raw: rawData,
      warnings,
      error_message: row.error_message
    });
  } catch (error) {
    console.error("Error obtenerDetalleConsulta:", error);
    return res.status(500).json({
      ok: false,
      mensaje: "Error obteniendo detalle de la consulta"
    });
  }
};
