import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { DataSource } from 'typeorm';

export async function runSqlMigrations(
  dataSource: DataSource,
  migrationsDir: string,
): Promise<string[]> {
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRows: Array<{ id: string }> = await dataSource.query(
    'SELECT id FROM schema_migrations ORDER BY id ASC',
  );
  const applied = new Set(appliedRows.map((row) => row.id));

  const files = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('.sql'))
    .sort();

  const newlyApplied: string[] = [];
  for (const file of files) {
    if (applied.has(file)) {
      continue;
    }
    const sql = await readFile(path.join(migrationsDir, file), 'utf8');
    await dataSource.transaction(async (manager) => {
      await manager.query(sql);
      await manager.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
    });
    newlyApplied.push(file);
  }
  return newlyApplied;
}
