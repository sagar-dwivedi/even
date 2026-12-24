// Just enough of D1 on top of bun:sqlite to run the worker's real SQL in tests.
import { Database } from 'bun:sqlite'

export async function testDb(): Promise<D1Database> {
  const sqlite = new Database(':memory:')
  sqlite.run('PRAGMA foreign_keys = ON')
  sqlite.run(await Bun.file(new URL('../schema.sql', import.meta.url)).text())

  function prepare(sql: string, values: (string | number)[] = []) {
    const run = () => {
      const statement = sqlite.query(sql)
      if (/^\s*select/i.test(sql)) return { results: statement.all(...values), meta: { changes: 0 } }
      return { results: [], meta: { changes: statement.run(...values).changes } }
    }
    return {
      bind: (...next: (string | number)[]) => prepare(sql, next),
      all: async () => run(),
      run: async () => run(),
      execute: run,
    }
  }

  return {
    prepare: (sql: string) => prepare(sql),
    batch: async (statements: { execute: () => unknown }[]) =>
      sqlite.transaction(() => statements.map((s) => s.execute()))(),
  } as unknown as D1Database
}
