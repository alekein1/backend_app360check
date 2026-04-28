require("dotenv").config();

const QUERY_COST = Number(process.env.QUERY_COST || 0.5);
const QUERY_TIMEZONE = process.env.QUERY_TIMEZONE || "America/Guayaquil";
const PREMIUM_WEEKDAY_START_HOUR = Number(process.env.PREMIUM_PLATE_START_HOUR || 8);
const PREMIUM_WEEKDAY_END_HOUR = Number(process.env.PREMIUM_PLATE_END_HOUR || 18);
const PREMIUM_SATURDAY_ENABLED = String(process.env.PREMIUM_PLATE_SATURDAY || "false").toLowerCase() === "true";

const PREMIUM_PLATE_URL = process.env.PREMIUM_PLATE_URL || "https://api360suite.pqautoexpert.ec/api/info/permiso-circulacion";
const PREMIUM_PLATE_TIMEOUT_MS = Number(process.env.PREMIUM_PLATE_TIMEOUT_MS || 60000);
const GRAVAMEN_PLATE_URL = process.env.GRAVAMEN_PLATE_URL || "https://api360suite.pqautoexpert.ec/api/info/bloqueos-gravamen";
const GRAVAMEN_PLATE_TIMEOUT_MS = Number(process.env.GRAVAMEN_PLATE_TIMEOUT_MS || 60000);

const DOMAIN_CHANGES_URL = process.env.DOMAIN_CHANGES_URL || "https://auto360suite.pqautoexpert.ec/api/historial/numero-cambios-dominio";
const DOMAIN_CHANGES_BEARER = process.env.DOMAIN_CHANGES_BEARER || "consulta_token_2026";
const DOMAIN_CHANGES_TIMEOUT_MS = Number(process.env.DOMAIN_CHANGES_TIMEOUT_MS || 60000);

const MATRICULA_URL = process.env.MATRICULA_URL || "https://auto360suite.pqautoexpert.ec/api/historial/valores-matricula";
const MATRICULA_TIMEOUT_MS = Number(process.env.MATRICULA_TIMEOUT_MS || 60000);

const OWNER_BY_PLATE_URL = process.env.OWNER_BY_PLATE_URL || "http://nessoftfact-001-site6.atempurl.com/api/ConsultasVehiculo/ConsultaPropietarioVehiculoPorPlaca";
const OWNER_BY_PLATE_APIKEY = process.env.OWNER_BY_PLATE_APIKEY || "sdfW45DSCGV21SAEFQ1";
const OWNER_BY_PLATE_TIMEOUT_MS = Number(process.env.OWNER_BY_PLATE_TIMEOUT_MS || 60000);

const VEHICLES_BY_CEDULA_URL = process.env.VEHICLES_BY_CEDULA_URL || "http://147.93.1.237/api/datos-personales/api_vehiculos.php";
const VEHICLES_BY_CEDULA_TIMEOUT_MS = Number(process.env.VEHICLES_BY_CEDULA_TIMEOUT_MS || 180000);

const REGISTRY_BY_CEDULA_URL = process.env.REGISTRY_BY_CEDULA_URL || "http://nessoftfact-001-site6.atempurl.com/api/ConsultasDatos/ConsultaCedulaV3";
const REGISTRY_BY_CEDULA_APIKEY = process.env.REGISTRY_BY_CEDULA_APIKEY || "3SDFLJKH6LIJGHSDF1";
const REGISTRY_BY_CEDULA_TIMEOUT_MS = Number(process.env.REGISTRY_BY_CEDULA_TIMEOUT_MS || 60000);

const BAD_HTML_FRAGMENT = '<img id="boton_certi" src="../../resources/icoContinuar.png" style="cursor: pointer" onclick="generaTramite();" title="Presione el botn para continuar."/>';

function toTwoDecimals(value) {
  const numericValue = Number(value || 0);
  return Number.isFinite(numericValue) ? numericValue.toFixed(2) : "0.00";
}

function normalizePlate(plate) {
  return String(plate || "").trim().toUpperCase();
}

function normalizeCedula(cedula) {
  return String(cedula || "").trim();
}

function isValidCedula(cedula) {
  return /^\d{10}$/.test(normalizeCedula(cedula));
}

function maskCedula(cedula) {
  const value = normalizeCedula(cedula);

  if (!value) {
    return null;
  }

  if (value.length <= 4) {
    return `${value.slice(0, 1)}***`;
  }

  return `${value.slice(0, 3)}****${value.slice(-3)}`;
}

function maskName(name) {
  const value = String(name || "").trim();

  if (!value) {
    return null;
  }

  return value
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 2) {
        return `${word[0] || ""}*`;
      }

      return `${word.slice(0, 2)}***`;
    })
    .join(" ");
}

function buildWarning(source, message, extra = {}) {
  return {
    source,
    message,
    ...extra
  };
}

function hasContent(value) {
  if (value === null || value === undefined) {
    return false;
  }

  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (typeof value === "object") {
    return Object.keys(value).length > 0;
  }

  if (typeof value === "string") {
    return value.trim().length > 0;
  }

  return true;
}

function pickFirstValue(...values) {
  for (const value of values) {
    if (value === 0 || value === false) {
      return value;
    }

    if (typeof value === "string") {
      const normalized = value.trim();

      if (normalized && normalized !== BAD_HTML_FRAGMENT) {
        return normalized;
      }

      continue;
    }

    if (Array.isArray(value)) {
      if (value.length > 0) {
        return value;
      }

      continue;
    }

    if (value && typeof value === "object") {
      const cleanedObject = cleanObject(value);

      if (Object.keys(cleanedObject).length > 0) {
        return cleanedObject;
      }

      continue;
    }

    if (value !== null && value !== undefined) {
      return value;
    }
  }

  return null;
}

function mergeObjectsWithFill(...objects) {
  const merged = {};

  for (const source of objects) {
    const cleaned = cleanObject(source);

    for (const [key, value] of Object.entries(cleaned)) {
      if (!hasContent(merged[key]) && hasContent(value)) {
        merged[key] = value;
      }
    }
  }

  return cleanObject(merged);
}

function firstNonEmptyArray(...values) {
  for (const value of values) {
    const cleaned = cleanArray(value);

    if (cleaned.length > 0) {
      return cleaned;
    }
  }

  return [];
}

function normalizeYesNoBoolean(value) {
  if (value === true || value === false) {
    return value;
  }

  const normalized = String(value || "").trim().toUpperCase();

  if (!normalized) {
    return null;
  }

  if (["SI", "S", "YES", "TRUE"].includes(normalized)) {
    return true;
  }

  if (["NO", "N", "FALSE"].includes(normalized)) {
    return false;
  }

  return value;
}

function cleanPlaceholderText(value) {
  const normalized = String(value || "").trim();
  return normalized && normalized !== "." ? normalized : null;
}

function hasStrongTechnicalFields(vehicleData) {
  const keys = [
    "motor",
    "chasis",
    "marca",
    "modelo",
    "color",
    "cilindraje",
    "anio",
    "anio_modelo",
    "anioModelo",
    "numeroMotor",
    "numeroChasis",
    "descripcionMarca",
    "descripcionModelo"
  ];

  return keys.filter((key) => hasContent(vehicleData?.[key])).length >= 3;
}

function cleanValue(value) {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (Array.isArray(value)) {
    const cleanedArray = value
      .map((item) => cleanValue(item))
      .filter((item) => item !== undefined && hasContent(item));

    return cleanedArray.length > 0 ? cleanedArray : undefined;
  }

  if (typeof value === "object") {
    const cleanedObject = {};

    for (const [key, item] of Object.entries(value)) {
      const cleanedItem = cleanValue(item);

      if (cleanedItem !== undefined && hasContent(cleanedItem)) {
        cleanedObject[key] = cleanedItem;
      }
    }

    return Object.keys(cleanedObject).length > 0 ? cleanedObject : undefined;
  }

  if (typeof value === "string") {
    const normalized = value.trim();

    if (!normalized || normalized === BAD_HTML_FRAGMENT) {
      return undefined;
    }

    return normalized;
  }

  return value;
}

function cleanObject(value) {
  const cleaned = cleanValue(value);

  return cleaned && typeof cleaned === "object" && !Array.isArray(cleaned) ? cleaned : {};
}

function cleanArray(value) {
  const cleaned = cleanValue(value);
  return Array.isArray(cleaned) ? cleaned : [];
}

function buildConsolidatedPlateSections({
  plate,
  resolvedCedula,
  ownerName,
  ownerPayload,
  vehiculoBd,
  antPayload,
  sriVehiculo,
  matriculaPayload,
  premiumVehiculo
}) {
  const ownerSource = cleanObject(ownerPayload);
  const vehiculoSource = cleanObject(vehiculoBd);
  const antSource = cleanObject(antPayload);
  const sriSource = cleanObject(sriVehiculo);
  const matriculaSource = cleanObject(matriculaPayload);
  const premiumSource = cleanObject(premiumVehiculo);

  const technicalSnapshot = cleanObject({
    placa: pickFirstValue(
      vehiculoSource.placa,
      sriSource.numeroPlaca,
      matriculaSource.placa,
      premiumSource.placa,
      plate
    ),
    motor: pickFirstValue(
      vehiculoSource.motor,
      sriSource.motor,
      sriSource.numeroMotor,
      premiumSource.motor,
      premiumSource.numeroMotor
    ),
    chasis: pickFirstValue(
      vehiculoSource.chasis,
      sriSource.chasis,
      sriSource.numeroChasis,
      premiumSource.chasis,
      premiumSource.numeroChasis
    ),
    marca: pickFirstValue(
      vehiculoSource.marca,
      matriculaSource.marca,
      sriSource.descripcionMarca,
      premiumSource.marca,
      premiumSource.descripcionMarca
    ),
    modelo: pickFirstValue(
      vehiculoSource.modelo,
      matriculaSource.modelo,
      sriSource.descripcionModelo,
      premiumSource.modelo,
      premiumSource.descripcionModelo
    ),
    color: pickFirstValue(
      vehiculoSource.color,
      matriculaSource.color,
      sriSource.colorVehiculo1,
      premiumSource.color,
      premiumSource.colorVehiculo1
    ),
    color2: pickFirstValue(
      vehiculoSource.color2,
      sriSource.colorVehiculo2,
      premiumSource.color2,
      premiumSource.colorVehiculo2
    ),
    cilindraje: pickFirstValue(
      vehiculoSource.cilindraje,
      matriculaSource.cilindraje,
      sriSource.cilindraje,
      premiumSource.cilindraje
    ),
    anio: pickFirstValue(
      vehiculoSource.anio,
      vehiculoSource.anio_modelo,
      matriculaSource.anioModelo,
      sriSource.anioAuto,
      premiumSource.anio,
      premiumSource.anioModelo
    ),
    anio_modelo: pickFirstValue(
      vehiculoSource.anio,
      vehiculoSource.anio_modelo,
      matriculaSource.anioModelo,
      sriSource.anioAuto,
      premiumSource.anio,
      premiumSource.anioModelo
    ),
    anioModelo: pickFirstValue(
      matriculaSource.anioModelo,
      vehiculoSource.anio,
      vehiculoSource.anio_modelo,
      sriSource.anioAuto,
      premiumSource.anioModelo
    ),
    tipo_vehiculo: pickFirstValue(
      vehiculoSource.tipo_vehiculo,
      matriculaSource.clase,
      sriSource.nombreClase,
      premiumSource.tipo_vehiculo,
      premiumSource.clase
    ),
    clase: pickFirstValue(
      matriculaSource.clase,
      vehiculoSource.tipo_vehiculo,
      sriSource.nombreClase,
      premiumSource.clase
    ),
    tipo_servicio: pickFirstValue(
      vehiculoSource.tipo_servicio,
      matriculaSource.servicio,
      sriSource.descripcionServicio,
      premiumSource.tipo_servicio,
      premiumSource.servicio
    ),
    servicio: pickFirstValue(
      matriculaSource.servicio,
      vehiculoSource.tipo_servicio,
      sriSource.descripcionServicio,
      premiumSource.servicio
    ),
    pais_fabricacion: pickFirstValue(
      vehiculoSource.pais_fabricacion,
      matriculaSource.paisFabricacion,
      sriSource.descripcionPais,
      premiumSource.pais_fabricacion,
      premiumSource.paisFabricacion
    ),
    paisFabricacion: pickFirstValue(
      matriculaSource.paisFabricacion,
      vehiculoSource.pais_fabricacion,
      sriSource.descripcionPais,
      premiumSource.paisFabricacion
    ),
    fecha_caducidad: pickFirstValue(
      vehiculoSource.fecha_caducidad,
      matriculaSource.fechaCaducidadMatricula,
      sriSource.fechaCaducidadMatricula,
      premiumSource.fecha_caducidad
    ),
    fechaCaducidadMatricula: pickFirstValue(
      matriculaSource.fechaCaducidadMatricula,
      vehiculoSource.fecha_caducidad,
      sriSource.fechaCaducidadMatricula
    ),
    fechaUltimaMatricula: pickFirstValue(
      matriculaSource.fechaUltimaMatricula,
      sriSource.fechaUltimaMatricula
    ),
    fechaRevision: pickFirstValue(
      matriculaSource.fechaRevision,
      sriSource.fechaRevision
    ),
    cantonMatricula: pickFirstValue(
      matriculaSource.cantonMatricula,
      sriSource.descripcionCanton
    ),
    camvCpn: pickFirstValue(
      matriculaSource.camvCpn,
      sriSource.numeroCamvCpn
    ),
    numeroCamvCpn: pickFirstValue(
      sriSource.numeroCamvCpn,
      matriculaSource.camvCpn
    ),
    anioUltimoPago: pickFirstValue(
      matriculaSource.anioUltimoPago,
      sriSource.ultimoAnioPagado
    ),
    ultimoAnioPagado: pickFirstValue(
      sriSource.ultimoAnioPagado,
      matriculaSource.anioUltimoPago
    ),
    estadoExoneracion: pickFirstValue(
      sriSource.estadoExoneracion,
      premiumSource.estadoExoneracion
    ),
    propietario: pickFirstValue(
      vehiculoSource.propietario,
      ownerName,
      antSource.nombres,
      ownerSource.nombres,
      premiumSource.propietario
    ),
    cedula: pickFirstValue(
      vehiculoSource.cedula,
      antSource.identificacion,
      ownerSource.identificacion,
      resolvedCedula
    ),
    email: pickFirstValue(
      antSource.email,
      ownerSource.email
    ),
    pasajeros: pickFirstValue(
      vehiculoSource.pasajeros,
      premiumSource.pasajeros
    )
  });

  const propietario = mergeObjectsWithFill(
    cleanObject({
      cedula: technicalSnapshot.cedula,
      nombres: technicalSnapshot.propietario,
      email: technicalSnapshot.email,
      telefono: pickFirstValue(
        ownerSource.telefono,
        ownerSource.celular
      ),
      direccion: cleanPlaceholderText(ownerSource.direccion),
      tipoIdentificacion: pickFirstValue(
        ownerSource.tipoIdentificacion,
        antSource.tipoIdentificacion,
        vehiculoSource.tipo_ident
      ),
      tieneBloqueo: pickFirstValue(
        ownerSource.tieneBloqueo,
        antSource.tieneBloqueo
      )
    }),
    cleanObject({
      email: ownerSource.email
    })
  );

  const vehiculo = cleanObject({
    marca: technicalSnapshot.marca,
    modelo: technicalSnapshot.modelo,
    anio: technicalSnapshot.anio,
    color: technicalSnapshot.color,
    color2: technicalSnapshot.color2,
    motor: technicalSnapshot.motor,
    chasis: technicalSnapshot.chasis,
    cilindraje: technicalSnapshot.cilindraje,
    clase: technicalSnapshot.clase || technicalSnapshot.tipo_vehiculo,
    servicio: technicalSnapshot.servicio || technicalSnapshot.tipo_servicio,
    paisFabricacion: technicalSnapshot.paisFabricacion || technicalSnapshot.pais_fabricacion,
    pasajeros: technicalSnapshot.pasajeros
  });

  const datos_matricula = cleanObject({
    fechaUltimaMatricula: pickFirstValue(
      matriculaSource.fechaUltimaMatricula,
      technicalSnapshot.fechaUltimaMatricula
    ),
    fechaCaducidadMatricula: pickFirstValue(
      matriculaSource.fechaCaducidadMatricula,
      technicalSnapshot.fechaCaducidadMatricula || technicalSnapshot.fecha_caducidad
    ),
    cantonMatricula: pickFirstValue(
      matriculaSource.cantonMatricula,
      technicalSnapshot.cantonMatricula
    ),
    fechaRevision: pickFirstValue(
      matriculaSource.fechaRevision,
      technicalSnapshot.fechaRevision
    ),
    estadoAuto: pickFirstValue(
      matriculaSource.estadoAuto,
      premiumSource.estadoAuto
    ),
    informacion: pickFirstValue(
      matriculaSource.informacion,
      premiumSource.informacion
    ),
    mensajeMotivoAuto: pickFirstValue(
      matriculaSource.mensajeMotivoAuto,
      sriSource.mensajeMotivoAuto
    ),
    camvCpn: pickFirstValue(
      matriculaSource.camvCpn,
      technicalSnapshot.camvCpn || technicalSnapshot.numeroCamvCpn
    ),
    fechaCompra: pickFirstValue(
      matriculaSource.fechaCompra,
      premiumSource.fechaCompra
    ),
    tipoUso: pickFirstValue(
      matriculaSource.tipoUso,
      premiumSource.tipoUso
    ),
    total: pickFirstValue(
      matriculaSource.total,
      premiumSource.total
    ),
    deudas: cleanArray(matriculaSource.deudas),
    tasas: cleanArray(matriculaSource.tasas),
    remision: pickFirstValue(
      matriculaSource.remision,
      premiumSource.remision
    )
  });

  const ant = cleanObject({
    emailValido: antSource.emailValido,
    tieneDeuda: antSource.tieneDeuda,
    tieneBloqueo: antSource.tieneBloqueo,
    idCliente: antSource.idCliente,
    cantTramites: antSource.cantTramites,
    requiereEmail: antSource.requiereEmail
  });

  const sri = cleanObject({
    codigoVehiculo: sriSource.codigoVehiculo,
    ultimoAnioPagado: pickFirstValue(
      sriSource.ultimoAnioPagado,
      technicalSnapshot.ultimoAnioPagado
    ),
    estadoExoneracion: pickFirstValue(
      sriSource.estadoExoneracion,
      technicalSnapshot.estadoExoneracion
    ),
    aplicaCuota: sriSource.aplicaCuota,
    observacion: sriSource.observacion,
    prohibidoEnajenar: sriSource.prohibidoEnajenar,
    total_deuda: pickFirstValue(
      sriSource.total_deuda,
      sriSource.totalDeuda
    )
  });

  return {
    propietario,
    vehiculo,
    ant,
    sri,
    datos_matricula
  };
}

function buildPlateSourceUsedLabel(results) {
  const uniqueSources = Array.from(
    new Set(results.map((result) => result?.source_used).filter(Boolean))
  );

  return uniqueSources.length > 0 ? uniqueSources.join("+") : "internal_plate";
}

function mergePlateNormalizedResults(plate, ...results) {
  const validResults = results.filter(Boolean);
  const mergedHistorialPropiedad = mergeObjectsWithFill(
    ...validResults.map((result) => result?.historial_propiedad)
  );
  const mergedVehiculo = mergeObjectsWithFill(
    ...validResults.map((result) => result?.vehiculo)
  );
  const mergedDatosMatricula = mergeObjectsWithFill(
    ...validResults.map((result) => result?.datos_matricula)
  );
  const mergedVigencia = mergeObjectsWithFill(
    ...validResults.map((result) => result?.vigencia)
  );
  const mergedRestricciones = mergeObjectsWithFill(
    ...validResults.map((result) => result?.restricciones)
  );
  const mergedReferenciaSistema = mergeObjectsWithFill(
    ...validResults.map((result) => result?.referencia_sistema)
  );
  const mergedResumen = mergeObjectsWithFill(
    ...validResults.map((result) => result?.resumen)
  );

  return {
    search_type: "plate",
    source_used: buildPlateSourceUsedLabel(validResults),
    found:
      validResults.some((result) => Boolean(result?.found)) ||
      hasStrongTechnicalFields(mergedVehiculo) ||
      hasContent(mergedDatosMatricula) ||
      hasContent(mergedRestricciones) ||
      hasContent(mergedVigencia),
    requires_manual_cedula:
      validResults.length > 0 &&
      validResults.every((result) => Boolean(result?.requires_manual_cedula)) &&
      !hasStrongTechnicalFields(mergedVehiculo),
    placa: plate,
    propietario: mergeObjectsWithFill(
      ...validResults.map((result) => result?.propietario)
    ),
    historial_propiedad: mergedHistorialPropiedad,
    vehiculo: mergedVehiculo,
    ant: mergeObjectsWithFill(
      ...validResults.map((result) => result?.ant)
    ),
    sri: mergeObjectsWithFill(
      ...validResults.map((result) => result?.sri)
    ),
    rubros: firstNonEmptyArray(
      ...validResults.map((result) => result?.rubros)
    ),
    datos_matricula: mergedDatosMatricula,
    vigencia: mergedVigencia,
    restricciones: mergedRestricciones,
    referencia_sistema: mergedReferenciaSistema,
    numero_cambios_dominio: pickFirstValue(
      ...validResults.map((result) => result?.numero_cambios_dominio)
    )
    ,
    resumen: mergedResumen
  };
}

function safeJsonParse(text) {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    });

    const rawText = await response.text();
    const data = safeJsonParse(rawText);

    return {
      responded: true,
      ok: response.ok,
      status: response.status,
      durationMs: Date.now() - startedAt,
      data,
      rawText,
      parseError: rawText && data === null ? "INVALID_JSON" : null,
      error: response.ok ? null : `HTTP ${response.status}`
    };
  } catch (error) {
    return {
      responded: false,
      ok: false,
      status: 0,
      durationMs: Date.now() - startedAt,
      data: null,
      rawText: null,
      parseError: null,
      error: error.message
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

function buildUrl(baseUrl, params = {}) {
  const url = new URL(baseUrl);

  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
}

async function requestPremiumPlate(plate) {
  const url = `${PREMIUM_PLATE_URL}/${encodeURIComponent(plate)}`;
  return fetchWithTimeout(url, {}, PREMIUM_PLATE_TIMEOUT_MS);
}

async function requestGravamenPlate(plate) {
  return fetchWithTimeout(
    buildUrl(GRAVAMEN_PLATE_URL, { placa: plate }),
    {},
    GRAVAMEN_PLATE_TIMEOUT_MS
  );
}

async function requestDomainChanges(plate) {
  return fetchWithTimeout(
    buildUrl(DOMAIN_CHANGES_URL, { placa: plate }),
    {
      headers: {
        Authorization: `Bearer ${DOMAIN_CHANGES_BEARER}`,
        "Content-Type": "application/json"
      }
    },
    DOMAIN_CHANGES_TIMEOUT_MS
  );
}

async function requestMatricula(plate) {
  return fetchWithTimeout(
    buildUrl(MATRICULA_URL, { placa: plate }),
    {},
    MATRICULA_TIMEOUT_MS
  );
}

async function requestOwnerByPlate(plate) {
  return fetchWithTimeout(
    buildUrl(OWNER_BY_PLATE_URL, {
      Apikey: OWNER_BY_PLATE_APIKEY,
      Placa: plate
    }),
    {},
    OWNER_BY_PLATE_TIMEOUT_MS
  );
}

async function requestVehiclesByCedula(cedula) {
  return fetchWithTimeout(
    buildUrl(VEHICLES_BY_CEDULA_URL, { cedula }),
    {},
    VEHICLES_BY_CEDULA_TIMEOUT_MS
  );
}

async function requestRegistryByCedula(cedula) {
  return fetchWithTimeout(
    buildUrl(REGISTRY_BY_CEDULA_URL, {
      Cedula: cedula,
      Apikey: REGISTRY_BY_CEDULA_APIKEY
    }),
    {},
    REGISTRY_BY_CEDULA_TIMEOUT_MS
  );
}

function getProviderPayload(result) {
  if (result.data !== null && result.data !== undefined) {
    return result.data;
  }

  if (result.rawText) {
    return result.rawText;
  }

  return null;
}

function getTimezoneParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: QUERY_TIMEZONE,
    weekday: "short",
    hour: "2-digit",
    hour12: false
  });

  const parts = formatter.formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return {
    weekday: values.weekday,
    hour: Number(values.hour || 0)
  };
}

function isPremiumScheduleActive(date = new Date()) {
  const { weekday, hour } = getTimezoneParts(date);
  const isWeekday = ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday);
  const isSaturday = weekday === "Sat";
  const allowedDay = isWeekday || (PREMIUM_SATURDAY_ENABLED && isSaturday);

  return allowedDay && hour >= PREMIUM_WEEKDAY_START_HOUR && hour < PREMIUM_WEEKDAY_END_HOUR;
}

function isPremiumPayloadUseful(payload) {
  return Boolean(payload?.success && payload?.informe && typeof payload.informe === "object");
}

function isGravamenPayloadUseful(payload) {
  return Boolean(payload?.success && payload?.data && typeof payload.data === "object");
}

function buildCompactPlateSummary({
  restricciones = {},
  sri = {},
  rubros = [],
  fiscalia = {},
  vigencia = {},
  numeroCambiosDominio = null,
  rawSummary = {}
}) {
  const totalDebt = Number(
    sri.total_deuda ||
      sri.totalDeuda ||
      rawSummary.total_deuda ||
      0
  );
  const totalDenuncias = Number(
    fiscalia.total_denuncias ||
      rawSummary.total_denuncias ||
      0
  );

  return cleanObject({
    vehiculo_robado: pickFirstValue(
      normalizeYesNoBoolean(restricciones.vehiculo_robado),
      fiscalia.vehiculo_robado,
      rawSummary.vehiculo_robado
    ),
    tiene_deudas: totalDebt > 0 || rubros.length > 0 || Boolean(rawSummary.tiene_deudas),
    total_deuda: totalDebt,
    total_denuncias: totalDenuncias,
    cambio_propietario: pickFirstValue(
      vigencia.cambioPropietario,
      vigencia.cambio_propietario,
      rawSummary.cambio_propietario
    ),
    prohibido_enajenar: pickFirstValue(
      normalizeYesNoBoolean(restricciones.prohibido_enajenar),
      rawSummary.prohibido_enajenar
    ),
    numero_cambios_dominio: pickFirstValue(
      numeroCambiosDominio,
      rawSummary.numero_cambios_dominio
    )
  });
}

function normalizePremiumPlatePayload(plate, payload) {
  const report = cleanObject(payload?.informe);
  const datosPrincipales = cleanObject(report.datos_principales);
  const datosTecnicos = cleanObject(report.datos_tecnicos);
  const propietarioActual = cleanObject(report.propietario_actual);
  const propietarioSri = cleanObject(report.propietario_registrado_sri);
  const propietarioAnterior = cleanObject(report.propietario_anterior);
  const matriculaRegistro = cleanObject(report.matricula_registro);
  const vigenciaEstado = cleanObject(report.vigencia_estado);
  const legalRestricciones = cleanObject(report.legal_restricciones);
  const referenciaSistema = cleanObject(report.referencia_sistema);

  const propietario = cleanObject({
    cedula:
      propietarioActual.cedula ||
      propietarioActual.identificacion ||
      propietarioSri.cedula ||
      propietarioSri.identificacion ||
      null,
    nombres:
      propietarioActual.nombres ||
      propietarioActual.nombre ||
      propietarioSri.nombres ||
      propietarioSri.nombre ||
      null,
    actual: propietarioActual,
    registrado_sri: propietarioSri,
    anterior: propietarioAnterior
  });
  const {
    numero_cambios_dominio: _ignoredNumeroCambiosDominio,
    ...legalRestriccionesBase
  } = legalRestricciones;
  const numeroCambiosDominio =
    legalRestricciones.numero_cambios_dominio ??
    referenciaSistema.numero_cambios_dominio ??
    null;

  const consolidatedSections = buildConsolidatedPlateSections({
    plate,
    resolvedCedula:
      propietarioActual.cedula ||
      propietarioActual.identificacion ||
      propietarioSri.cedula ||
      propietarioSri.identificacion ||
      null,
    ownerName:
      propietarioActual.nombres ||
      propietarioActual.nombre ||
      propietarioSri.nombres ||
      propietarioSri.nombre ||
      null,
    ownerPayload: cleanObject({
      cedula:
        propietarioActual.cedula ||
        propietarioActual.identificacion ||
        propietarioSri.cedula ||
        propietarioSri.identificacion ||
        null,
      identificacion:
        propietarioActual.identificacion ||
        propietarioActual.cedula ||
        propietarioSri.identificacion ||
        propietarioSri.cedula ||
        null,
      nombres:
        propietarioActual.nombres ||
        propietarioActual.nombre ||
        propietarioSri.nombres ||
        propietarioSri.nombre ||
        null
    }),
    vehiculoBd: cleanObject({ ...datosPrincipales, ...datosTecnicos }),
    antPayload: null,
    sriVehiculo: null,
    matriculaPayload: matriculaRegistro,
    premiumVehiculo: cleanObject({ ...datosPrincipales, ...datosTecnicos, ...matriculaRegistro })
  });

  return {
    search_type: "plate",
    source_used: "premium_plate",
    found: hasContent(report),
    requires_manual_cedula: false,
    placa: plate,
    propietario: mergeObjectsWithFill(
      consolidatedSections.propietario,
      cleanObject({
        cedula: propietario.cedula,
        nombres: propietario.nombres,
        email: propietarioActual.email || propietarioSri.email || null,
        telefono: cleanPlaceholderText(propietarioActual.telefono),
        direccion: cleanPlaceholderText(propietarioActual.direccion)
      })
    ),
    historial_propiedad: cleanObject({
      propietario_anterior: propietarioAnterior,
      propietario_registrado_sri: propietarioSri
    }),
    vehiculo: consolidatedSections.vehiculo,
    ant: consolidatedSections.ant,
    sri: consolidatedSections.sri,
    rubros: [],
    datos_matricula: consolidatedSections.datos_matricula,
    vigencia: cleanObject({
      cambioPropietario: vigenciaEstado.cambio_propietario
    }),
    restricciones: cleanObject(legalRestriccionesBase),
    referencia_sistema: cleanObject({
      ...referenciaSistema,
      camvCpn: pickFirstValue(
        referenciaSistema.camvCpn,
        referenciaSistema.canvcp,
        consolidatedSections.datos_matricula.camvCpn
      )
    }),
    numero_cambios_dominio: numeroCambiosDominio,
    resumen: buildCompactPlateSummary({
      restricciones: legalRestriccionesBase,
      vigencia: {
        cambioPropietario: vigenciaEstado.cambio_propietario
      },
      numeroCambiosDominio
    })
  };
}

function normalizeGravamenPlatePayload(plate, payload) {
  const report = cleanObject(payload?.data);
  const vehicle = cleanObject(report.vehiculo);
  const identification = cleanObject(report.identificacion);
  const currentOwner = cleanObject(report.propietario_actual);
  const previousOwner = cleanObject(report.propietario_anterior);
  const potentialOwner = cleanObject(report.propietario_potencial);
  const matricula = cleanObject(report.matricula);
  const vigencia = cleanObject(report.vigencia);
  const restricciones = cleanObject(report.restricciones);
  const referenciaSistema = cleanObject(report.referencia_sistema);
  const numeroCambiosDominio = referenciaSistema.numero_cambios_dominio ?? null;

  return {
    search_type: "plate",
    source_used: "bloqueos_gravamen",
    found: hasContent(report),
    requires_manual_cedula: false,
    placa: plate,
    propietario: cleanObject({
      cedula: currentOwner.cedula,
      nombres: currentOwner.nombre,
      email: currentOwner.correo,
      telefono: cleanPlaceholderText(currentOwner.telefono),
      direccion: cleanPlaceholderText(currentOwner.direccion)
    }),
    historial_propiedad: cleanObject({
      propietario_anterior: previousOwner,
      propietario_potencial: potentialOwner
    }),
    vehiculo: cleanObject({
      marca: vehicle.marca,
      modelo: vehicle.modelo,
      anio: vehicle.anio,
      clase: vehicle.clase,
      tipo: vehicle.tipo,
      servicio: vehicle.servicio,
      peso: vehicle.peso,
      capacidad: vehicle.capacidad,
      cilindraje: vehicle.cilindraje,
      combustible: vehicle.combustible,
      color: pickFirstValue(vehicle.color_1, vehicle.color),
      color2: pickFirstValue(vehicle.color_2, vehicle.color2),
      ejes: vehicle.ejes,
      ruedas: vehicle.ruedas,
      motor: identification.motor,
      chasis: identification.chasis,
      carroceria: identification.carroceria,
      paisOrigen: identification.pais_origen
    }),
    ant: {},
    sri: {},
    rubros: [],
    datos_matricula: cleanObject({
      anioMatriculado: matricula.anio_matriculado,
      fechaMatricula: matricula.fecha_matricula,
      fechaCompraVenta: matricula.fecha_compra_venta,
      inicioContrato: matricula.inicio_contrato,
      institucion: matricula.institucion,
      camvCpn: referenciaSistema.canvcp
    }),
    vigencia: cleanObject({
      estadoVehiculo: vigencia.estado_vehiculo,
      estadoServicio: vigencia.estado_servicio,
      estadoInformacion: vigencia.estado_informacion,
      estadoPcir: vigencia.estado_pcir,
      fechaCaducidadMatricula: vigencia.fecha_caducidad,
      inicioVigencia: vigencia.inicio_vigencia,
      desdePcir: vigencia.desde_pcir,
      hastaPcir: vigencia.hasta_pcir
    }),
    restricciones,
    referencia_sistema: cleanObject({
      contrato: referenciaSistema.contrato,
      camvCpn: referenciaSistema.canvcp,
      idAlterno: referenciaSistema.id_alterno,
      idMovimiento: referenciaSistema.id_movimiento,
      numeroRevision: referenciaSistema.numero_revision,
      numeroTraspaso: referenciaSistema.numero_traspaso
    }),
    numero_cambios_dominio: numeroCambiosDominio,
    resumen: buildCompactPlateSummary({
      restricciones,
      vigencia,
      numeroCambiosDominio
    })
  };
}

function normalizeInternalPlatePayload({
  plate,
  resolvedCedula,
  ownerName,
  ownerPayload,
  vehiclesPayload,
  matriculaPayload,
  domainChangesPayload
}) {
  const matchedVehicle = Array.isArray(vehiclesPayload?.vehiculos)
    ? vehiclesPayload.vehiculos.find(
        (vehicle) => normalizePlate(vehicle?.placa) === plate
      )
    : null;

  const vehiculo = cleanObject(matchedVehicle?.vehiculo_bd);
  const ant = cleanObject(matchedVehicle?.ant);
  const sriVehiculo = cleanObject(matchedVehicle?.sri?.vehiculo);
  const fiscalia = cleanObject(matchedVehicle?.fiscalia);
  const rubros = cleanArray(
    Array.isArray(matchedVehicle?.sri?.rubros)
      ? matchedVehicle.sri.rubros.map((item) => cleanObject(item))
      : []
  );
  const consolidatedSections = buildConsolidatedPlateSections({
    plate,
    resolvedCedula,
    ownerName,
    ownerPayload,
    vehiculoBd: matchedVehicle?.vehiculo_bd,
    antPayload: matchedVehicle?.ant,
    sriVehiculo: matchedVehicle?.sri?.vehiculo,
    matriculaPayload,
    premiumVehiculo: null
  });
  const resumen = cleanObject({
    ...cleanObject(matchedVehicle?.resumen_vehiculo),
    fiscalia,
    resumen_general: cleanObject(vehiclesPayload?.resumen_general)
  });
  const numeroCambiosDominio =
    domainChangesPayload?.numero_cambios_dominio ??
    domainChangesPayload?.data?.numero_cambios_dominio ??
    null;

  return {
    search_type: "plate",
    source_used: "internal_plate",
    found: Boolean(matchedVehicle),
    requires_manual_cedula: !resolvedCedula,
    placa: plate,
    propietario: cleanObject({
      ...consolidatedSections.propietario,
      cedula:
        consolidatedSections.propietario.cedula ||
        resolvedCedula ||
        null,
      nombres:
        consolidatedSections.propietario.nombres ||
        ownerName ||
        vehiculo.propietario ||
        vehiclesPayload?.propietario?.datos_personales?.nombre ||
        null
    }),
    vehiculo: consolidatedSections.vehiculo,
    ant: consolidatedSections.ant,
    sri: cleanObject({
      ...consolidatedSections.sri,
      total_deuda: Number(matchedVehicle?.sri?.totalDeuda || 0)
    }),
    rubros,
    datos_matricula: consolidatedSections.datos_matricula,
    vigencia: {},
    restricciones: {},
    referencia_sistema: cleanObject({
      camvCpn: consolidatedSections.datos_matricula.camvCpn
    }),
    numero_cambios_dominio: numeroCambiosDominio,
    resumen: buildCompactPlateSummary({
      sri: {
        total_deuda: Number(matchedVehicle?.sri?.totalDeuda || 0)
      },
      rubros,
      fiscalia,
      numeroCambiosDominio,
      rawSummary: resumen
    })
  };
}

function normalizeCedulaPayload(cedula, registryPayload, vehiclesPayload) {
  const personaRaw =
    Array.isArray(registryPayload) && registryPayload[1] === false
      ? registryPayload[2]?.[0]
      : null;

  const persona = cleanObject(personaRaw);
  const vehiculos = cleanArray(
    Array.isArray(vehiclesPayload?.vehiculos)
      ? vehiclesPayload.vehiculos.map((vehicle) =>
          cleanObject({
            placa: vehicle?.placa || "",
            datos_bd: cleanObject(vehicle?.vehiculo_bd),
            ant: cleanObject(vehicle?.ant),
            sri: cleanObject({
              vehiculo: cleanObject(vehicle?.sri?.vehiculo),
              rubros: cleanArray(
                Array.isArray(vehicle?.sri?.rubros)
                  ? vehicle.sri.rubros.map((item) => cleanObject(item))
                  : []
              ),
              total_deuda: Number(vehicle?.sri?.totalDeuda || 0)
            }),
            fiscalia: cleanObject(vehicle?.fiscalia),
            resumen: cleanObject(vehicle?.resumen_vehiculo)
          })
        )
      : []
  );

  const telefonos = cleanArray(vehiclesPayload?.propietario?.telefonos);
  const resumenGeneral = cleanObject(vehiclesPayload?.resumen_general);
  const found = hasContent(persona) || vehiculos.length > 0 || telefonos.length > 0;

  return {
    search_type: "cedula",
    source_used: "cedula_full",
    found,
    cedula,
    persona,
    telefonos,
    total_telefonos: Number(vehiclesPayload?.propietario?.total_telefonos || telefonos.length || 0),
    vehiculos,
    resumen_general: resumenGeneral
  };
}

function collectSourceState({
  sourceName,
  result,
  raw,
  warnings
}) {
  raw[sourceName] = getProviderPayload(result);

  if (!result.responded) {
    warnings.push(buildWarning(sourceName, "La fuente no respondió", { error: result.error || null }));
    return false;
  }

  if (!result.ok) {
    warnings.push(buildWarning(sourceName, "La fuente respondió con error HTTP", { status: result.status }));
  } else if (result.parseError) {
    warnings.push(buildWarning(sourceName, "La fuente respondió con contenido no JSON"));
  }

  return true;
}

async function runPlateQuery({ plate, cedula }) {
  const normalizedPlate = normalizePlate(plate);
  const normalizedCedula = isValidCedula(cedula) ? normalizeCedula(cedula) : null;
  const warnings = [];
  const raw = {
    premium_plate: null,
    bloqueos_gravamen: null,
    owner_by_plate: null,
    vehicles_by_cedula: null,
    matricula: null,
    domain_changes: null
  };
  const respondedSources = [];
  const startedAt = Date.now();
  const premiumEnabled = isPremiumScheduleActive();
  let premiumNormalized = null;
  let gravamenNormalized = null;

  if (premiumEnabled) {
    const premiumResult = await requestPremiumPlate(normalizedPlate);

    if (collectSourceState({
      sourceName: "premium_plate",
      result: premiumResult,
      raw,
      warnings
    })) {
      respondedSources.push("premium_plate");
    }

    if (isPremiumPayloadUseful(premiumResult.data)) {
      premiumNormalized = normalizePremiumPlatePayload(normalizedPlate, premiumResult.data);

      if (
        !hasStrongTechnicalFields(premiumNormalized.vehiculo) ||
        !hasContent(premiumNormalized.datos_matricula)
      ) {
        warnings.push(buildWarning("premium_plate", "La respuesta premium fue parcial; se intentará enriquecer con fuentes internas"));
      }
    } else if (premiumResult.responded) {
      warnings.push(buildWarning("premium_plate", "La fuente premium no entregó un informe utilizable"));
    }
  }

  const [gravamenResult, domainResult, matriculaResult] = await Promise.all([
    requestGravamenPlate(normalizedPlate),
    requestDomainChanges(normalizedPlate),
    requestMatricula(normalizedPlate)
  ]);

  if (collectSourceState({
    sourceName: "bloqueos_gravamen",
    result: gravamenResult,
    raw,
    warnings
  })) {
    respondedSources.push("bloqueos_gravamen");
  }

  if (isGravamenPayloadUseful(gravamenResult.data)) {
    gravamenNormalized = normalizeGravamenPlatePayload(normalizedPlate, gravamenResult.data);
  } else if (gravamenResult.responded) {
    warnings.push(buildWarning("bloqueos_gravamen", "La fuente de bloqueos y gravamen no entregó un informe utilizable"));
  }

  if (collectSourceState({
    sourceName: "domain_changes",
    result: domainResult,
    raw,
    warnings
  })) {
    respondedSources.push("domain_changes");
  }

  if (collectSourceState({
    sourceName: "matricula",
    result: matriculaResult,
    raw,
    warnings
  })) {
    respondedSources.push("matricula");
  }

  let resolvedCedula =
    normalizedCedula ||
    normalizeCedula(gravamenResult.data?.data?.propietario_actual?.cedula);
  let ownerName = gravamenResult.data?.data?.propietario_actual?.nombre || null;
  let ownerPayload = cleanObject({
    identificacion: gravamenResult.data?.data?.propietario_actual?.cedula || null,
    cedula: gravamenResult.data?.data?.propietario_actual?.cedula || null,
    nombres: gravamenResult.data?.data?.propietario_actual?.nombre || null,
    email: gravamenResult.data?.data?.propietario_actual?.correo || null,
    telefono: gravamenResult.data?.data?.propietario_actual?.telefono || null,
    direccion: gravamenResult.data?.data?.propietario_actual?.direccion || null
  });

  if (!resolvedCedula) {
    const ownerResult = await requestOwnerByPlate(normalizedPlate);

    if (collectSourceState({
      sourceName: "owner_by_plate",
      result: ownerResult,
      raw,
      warnings
    })) {
      respondedSources.push("owner_by_plate");
    }

    resolvedCedula = normalizeCedula(ownerResult.data?.identificacion);
    ownerName = ownerResult.data?.nombres || null;
    ownerPayload = cleanObject(ownerResult.data);

    if (!isValidCedula(resolvedCedula)) {
      const normalized = normalizeInternalPlatePayload({
        plate: normalizedPlate,
        resolvedCedula: null,
        ownerName,
        ownerPayload,
        vehiclesPayload: null,
        matriculaPayload: matriculaResult.data?.data || matriculaResult.data,
        domainChangesPayload: domainResult.data?.data || domainResult.data
      });
      const finalNormalized = mergePlateNormalizedResults(
        normalizedPlate,
        gravamenNormalized,
        normalized,
        premiumNormalized
      );

      warnings.push(buildWarning("owner_by_plate", "No se pudo resolver la cédula del propietario"));

      return {
        apiProvider: finalNormalized.source_used,
        sourceUsed: finalNormalized.source_used,
        sourcesUsed: Array.from(new Set(respondedSources)),
        warnings,
        raw,
        normalized: finalNormalized,
        billable: respondedSources.length > 0,
        responseTimeMs: Date.now() - startedAt
      };
    }
  }

  const vehiclesResult = await requestVehiclesByCedula(resolvedCedula);

  if (collectSourceState({
    sourceName: "vehicles_by_cedula",
    result: vehiclesResult,
    raw,
    warnings
  })) {
    respondedSources.push("vehicles_by_cedula");
  }

  const normalized = normalizeInternalPlatePayload({
    plate: normalizedPlate,
    resolvedCedula,
    ownerName,
    ownerPayload,
    vehiclesPayload: vehiclesResult.data,
    matriculaPayload: matriculaResult.data?.data || matriculaResult.data,
    domainChangesPayload: domainResult.data?.data || domainResult.data
  });
  const finalNormalized = mergePlateNormalizedResults(
    normalizedPlate,
    gravamenNormalized,
    normalized,
    premiumNormalized
  );

  if (!finalNormalized.found) {
    warnings.push(buildWarning("vehicles_by_cedula", "No se encontró coincidencia exacta de la placa en la respuesta por cédula"));
  }

  return {
    apiProvider: finalNormalized.source_used,
    sourceUsed: finalNormalized.source_used,
    sourcesUsed: Array.from(new Set(respondedSources)),
    warnings,
    raw,
    normalized: finalNormalized,
    billable: respondedSources.length > 0,
    responseTimeMs: Date.now() - startedAt
  };
}

async function runCedulaQuery({ cedula }) {
  const normalizedCedula = normalizeCedula(cedula);
  const warnings = [];
  const raw = {
    registro_civil: null,
    vehicles_by_cedula: null
  };
  const respondedSources = [];
  const startedAt = Date.now();

  const [registryResult, vehiclesResult] = await Promise.all([
    requestRegistryByCedula(normalizedCedula),
    requestVehiclesByCedula(normalizedCedula)
  ]);

  if (collectSourceState({
    sourceName: "registro_civil",
    result: registryResult,
    raw,
    warnings
  })) {
    respondedSources.push("registro_civil");
  }

  if (collectSourceState({
    sourceName: "vehicles_by_cedula",
    result: vehiclesResult,
    raw,
    warnings
  })) {
    respondedSources.push("vehicles_by_cedula");
  }

  const normalized = normalizeCedulaPayload(
    normalizedCedula,
    registryResult.data,
    vehiclesResult.data
  );

  if (!normalized.found) {
    warnings.push(buildWarning("cedula_query", "La consulta respondió sin datos relevantes"));
  }

  return {
    apiProvider: "cedula_full",
    sourceUsed: "cedula_full",
    sourcesUsed: Array.from(new Set(respondedSources)),
    warnings,
    raw,
    normalized,
    billable: respondedSources.length > 0,
    responseTimeMs: Date.now() - startedAt
  };
}

module.exports = {
  QUERY_COST,
  cleanArray,
  cleanObject,
  fetchWithTimeout,
  isPremiumScheduleActive,
  isValidCedula,
  maskCedula,
  maskName,
  normalizeCedula,
  normalizePlate,
  runCedulaQuery,
  runPlateQuery,
  toTwoDecimals
};
