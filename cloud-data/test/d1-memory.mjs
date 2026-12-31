// Minimal D1 stand-in over node:sqlite for Worker unit tests.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const schema = readFileSync(fileURLToPath(new URL('../schema.local.sql', import.meta.url)), 'utf8');

export function memoryD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);

  function wrap(sql, bound = []) {
    return {
      bind(...args) { return wrap(sql, args); },
      async first() {
        const row = db.prepare(sql).get(...bound);
        return row ?? null;
      },
      async all() {
        return { results: db.prepare(sql).all(...bound) };
      },
      async run() {
        const info = db.prepare(sql).run(...bound);
        return { success: true, meta: { changes: info.changes, last_row_id: Number(info.lastInsertRowid) } };
      },
    };
  }

  return {
    prepare(sql) { return wrap(sql); },
    async batch(stmts) {
      const out = [];
      db.exec('BEGIN');
      try {
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
      return out;
    },
    _db: db,
  };
}
