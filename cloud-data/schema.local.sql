-- Local/test schema only. Production D1 prsa-data already mirrors these tables.
-- Timestamps are UTC ISO text without a timezone suffix.

CREATE TABLE IF NOT EXISTS battcal_status (
  id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS battcal_cycles (
  id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS battcal_log (
  id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS battcal_evidence (
  id INTEGER PRIMARY KEY,
  payload TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS battcal_telemetry (
  ts TEXT PRIMARY KEY,
  state TEXT,
  pct REAL,
  charging TEXT,
  raw_current_mah REAL,
  raw_max_mah REAL,
  voltage_mv REAL,
  amperage_ma REAL,
  battery_w REAL,
  adapter_w REAL,
  temp_c REAL
);

CREATE TABLE IF NOT EXISTS battcal_commands (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT,
  command TEXT,
  arg TEXT,
  status TEXT DEFAULT 'pending',
  executed_at TEXT,
  result TEXT
);
