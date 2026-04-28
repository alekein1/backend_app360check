const db = require("./db");

async function getDatabaseName() {
  const [[row]] = await db.query("SELECT DATABASE() AS db_name");
  return row?.db_name;
}

async function getColumns(databaseName, tableName) {
  const [rows] = await db.query(
    `SELECT COLUMN_NAME, IS_NULLABLE
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    [databaseName, tableName]
  );

  return new Map(rows.map((row) => [row.COLUMN_NAME, row]));
}

async function getIndexes(databaseName, tableName) {
  const [rows] = await db.query(
    `SELECT DISTINCT INDEX_NAME
     FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    [databaseName, tableName]
  );

  return new Set(rows.map((row) => row.INDEX_NAME));
}

async function getForeignKeys(databaseName, tableName) {
  const [rows] = await db.query(
    `SELECT CONSTRAINT_NAME
     FROM information_schema.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    [databaseName, tableName]
  );

  return new Set(rows.map((row) => row.CONSTRAINT_NAME));
}

async function runQueries(label, queries) {
  for (const query of queries) {
    console.log(`Running ${label}: ${query}`);
    await db.query(query);
  }
}

async function migrateQueriesTable(databaseName) {
  const columns = await getColumns(databaseName, "queries");
  const indexes = await getIndexes(databaseName, "queries");
  const foreignKeys = await getForeignKeys(databaseName, "queries");
  const statements = [];

  if (columns.get("plate")?.IS_NULLABLE !== "YES") {
    statements.push("ALTER TABLE queries MODIFY COLUMN plate VARCHAR(20) NULL");
  }

  if (!columns.has("search_type")) {
    statements.push("ALTER TABLE queries ADD COLUMN search_type ENUM('plate','cedula') NOT NULL DEFAULT 'plate' AFTER query_type");
  }

  if (!columns.has("cedula")) {
    statements.push("ALTER TABLE queries ADD COLUMN cedula VARCHAR(10) NULL AFTER plate");
  }

  if (!columns.has("charged_amount")) {
    statements.push("ALTER TABLE queries ADD COLUMN charged_amount DECIMAL(12,2) NOT NULL DEFAULT 0.50 AFTER cost");
  }

  if (!columns.has("consent_id")) {
    statements.push("ALTER TABLE queries ADD COLUMN consent_id BIGINT UNSIGNED NULL AFTER charged_amount");
  }

  if (!columns.has("sources_used")) {
    statements.push("ALTER TABLE queries ADD COLUMN sources_used JSON NULL AFTER error_message");
  }

  if (!columns.has("found")) {
    statements.push("ALTER TABLE queries ADD COLUMN found TINYINT(1) NOT NULL DEFAULT 0 AFTER sources_used");
  }

  await runQueries("queries columns", statements);

  const updatedIndexes = await getIndexes(databaseName, "queries");
  const updatedForeignKeys = await getForeignKeys(databaseName, "queries");
  const postStatements = [];

  if (!updatedIndexes.has("idx_queries_search_type")) {
    postStatements.push("CREATE INDEX idx_queries_search_type ON queries (search_type)");
  }

  if (!updatedIndexes.has("idx_queries_cedula")) {
    postStatements.push("CREATE INDEX idx_queries_cedula ON queries (cedula)");
  }

  if (!updatedIndexes.has("idx_queries_consent_id")) {
    postStatements.push("CREATE INDEX idx_queries_consent_id ON queries (consent_id)");
  }

  if (!updatedForeignKeys.has("fk_queries_consent")) {
    postStatements.push("ALTER TABLE queries ADD CONSTRAINT fk_queries_consent FOREIGN KEY (consent_id) REFERENCES user_consents(id) ON DELETE SET NULL ON UPDATE CASCADE");
  }

  await runQueries("queries indexes/fk", postStatements);
}

async function migrateQueryResultsTable(databaseName) {
  const columns = await getColumns(databaseName, "query_results");
  const statements = [];

  if (!columns.has("normalized_result_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN normalized_result_json JSON NULL AFTER raw_summary_json");
  }

  if (!columns.has("raw_sources_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN raw_sources_json JSON NULL AFTER normalized_result_json");
  }

  if (!columns.has("person_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN person_json JSON NULL AFTER raw_sources_json");
  }

  if (!columns.has("vehicles_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN vehicles_json JSON NULL AFTER person_json");
  }

  if (!columns.has("phones_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN phones_json JSON NULL AFTER vehicles_json");
  }

  if (!columns.has("warnings_json")) {
    statements.push("ALTER TABLE query_results ADD COLUMN warnings_json JSON NULL AFTER phones_json");
  }

  await runQueries("query_results columns", statements);
}

async function backfillQueries() {
  await db.query(
    `UPDATE queries
     SET search_type = COALESCE(search_type, 'plate'),
         charged_amount = COALESCE(charged_amount, cost),
         found = COALESCE(found, 0)`
  );
}

async function main() {
  const databaseName = await getDatabaseName();

  if (!databaseName) {
    throw new Error("No se pudo determinar la base de datos activa");
  }

  await migrateQueriesTable(databaseName);
  await migrateQueryResultsTable(databaseName);
  await backfillQueries();

  console.log("Query schema migration completed successfully.");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Query schema migration failed:", error);
    process.exit(1);
  });
