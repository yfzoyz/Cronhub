// 测试用 node:sqlite 内存库 + D1 最小适配（list.order / monitor.hotqueries /
// monitor.schedule 三处原先各写一份）。只供 *.test.ts import，不参与生产打包。
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import schemaSql from "../schema.sql?raw";
import type { Env } from "./types";

/** D1 最小适配：prepare/bind/first/all/run/batch；其余 D1 方法本测试不涉及 */
class Stmt {
  constructor(private db: DatabaseSync, private sql: string, private params: unknown[] = []) {}
  bind(...params: unknown[]) {
    return new Stmt(this.db, this.sql, params);
  }
  first<T>(): T | null {
    return (this.db.prepare(this.sql).get(...(this.params as SQLInputValue[])) as T | undefined) ?? null;
  }
  all<T>(): { results: T[] } {
    return { results: this.db.prepare(this.sql).all(...(this.params as SQLInputValue[])) as T[] };
  }
  run(): { meta: { changes: number } } {
    return {
      meta: { changes: Number(this.db.prepare(this.sql).run(...(this.params as SQLInputValue[])).changes) },
    };
  }
}

export function makeEnv(db: DatabaseSync): Env {
  const fake = {
    prepare: (sql: string) => new Stmt(db, sql),
    batch: (stmts: Stmt[]) => stmts.map((s) => s.run()),
  };
  return { DB: fake } as unknown as Env;
}

export function freshDb(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec(schemaSql);
  return db;
}
