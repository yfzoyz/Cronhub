// 测试用 node:sqlite 内存库 + D1 最小适配。只供 *.test.ts import，不参与生产打包。
import { DatabaseSync } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import type { Env } from "./types";

/** D1 最小适配：prepare/bind/first/all/run；其余 D1 方法本测试不涉及 */
class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]) {
    return new Stmt(this.db, this.sql, params);
  }
  first<T>(): T | null {
    return (this.db.prepare(this.sql).get(...(this.params as unknown[])) as T | undefined) ?? null;
  }
  all<T>(): { results: T[] } {
    return { results: this.db.prepare(this.sql).all(...(this.params as unknown[])) as T[] };
  }
  run(): { meta: { changes: number } } {
    return {
      meta: { changes: Number(this.db.prepare(this.sql).run(...(this.params as unknown[])).changes) },
    };
  }
}

export function makeEnv(db: DatabaseSync, extra: Record<string, unknown> = {}): Env {
  const fake = {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: async (stmts: Stmt[]) => stmts.map((st) => st.run()),
  };
  return { DB: fake, ...extra } as unknown as Env;
}

export function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  return db;
}
