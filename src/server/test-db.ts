// 测试用 node:sqlite 内存库 + 数据库最小适配（list.order / monitor.hotqueries /
// monitor.schedule 三处原先各写一份）。只供 *.test.ts import，不参与生产打包。
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import type { Database, DbStatement, Env } from "./types";

/** 数据库最小适配：prepare/bind/first/all/run/batch，与生产 database 同形 */
class Stmt implements DbStatement {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]): DbStatement {
    return new Stmt(this.db, this.sql, params);
  }
  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...(this.params as SQLInputValue[])) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    if (col !== undefined) return (row[col] ?? null) as T;
    return row as T;
  }
  async all<T = Record<string, unknown>>(): Promise<{ results: T[] }> {
    return { results: this.db.prepare(this.sql).all(...(this.params as SQLInputValue[])) as T[] };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const r = this.db.prepare(this.sql).run(...(this.params as SQLInputValue[]));
    return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export function makeEnv(db: DatabaseSync): Env {
  const database: Database = {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: async (stmts: DbStatement[]) => {
      const out: unknown[] = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
  return { DB: database } as Env;
}

export function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  return db;
}
