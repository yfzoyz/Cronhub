// 数据库接口（src/server/types.ts 的 Database）的 node:sqlite 实现。
// 只实现代码实际用到的子集：prepare/bind/all/first/run、batch；另加 execSync。
// 语义：all→{results,meta}，run→{meta:{changes,last_row_id}}，
// first→首行或 null，batch 在单个事务里顺序执行并返回每条结果。
import { DatabaseSync } from "node:sqlite";
import type { Database, DbStatement } from "../src/server/types";

type Param = null | number | string | bigint | Uint8Array;

function normParams(params: unknown[]): Param[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    if (p instanceof ArrayBuffer) return new Uint8Array(p);
    return p as Param;
  });
}

type Stmt = ReturnType<DatabaseSync["prepare"]>;

class Prepared implements DbStatement {
  constructor(
    private stmtOf: (sql: string) => Stmt,
    readonly sql: string,
    readonly params: Param[] = [],
  ) {}

  bind(...params: unknown[]): DbStatement {
    return new Prepared(this.stmtOf, this.sql, normParams(params));
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true; meta: object }> {
    const rows = this.stmtOf(this.sql).all(...this.params) as T[];
    return { results: rows, success: true, meta: {} };
  }

  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const row = this.stmtOf(this.sql).get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (col !== undefined) return (row[col] ?? null) as T;
    return row as T;
  }

  async run(): Promise<{ success: true; meta: { changes: number; last_row_id: number } }> {
    const stmt = this.stmtOf(this.sql);
    // RETURNING 语句走 run() 时仍执行写入；node:sqlite 的 run() 同样可用
    const r = stmt.run(...this.params);
    return {
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }

  /** batch 内部用：同步执行并返回 batch 元素同形的结果 */
  runSync(): { results: unknown[]; success: true; meta: { changes: number; last_row_id: number } } {
    const stmt = this.stmtOf(this.sql);
    if (/^\s*(select|with)\b/i.test(this.sql) || /\breturning\b/i.test(this.sql)) {
      const rows = stmt.all(...this.params);
      return { results: rows, success: true, meta: { changes: rows.length, last_row_id: 0 } };
    }
    const r = stmt.run(...this.params);
    return {
      results: [],
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }
}

export class SqliteDatabase implements Database {
  private db: DatabaseSync;
  /** 有界语句缓存：同一 SQL 反复 prepare 是纯开销（tick 每秒、beats 逐监控） */
  private stmtCache = new Map<string, Stmt>();

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    // busy_timeout：备份 checkpoint/恢复等第二连接撞锁时等待而非立即报错；
    // cache_size 8MB + temp_store=MEMORY：聚合排序少落盘。
    // synchronous 保持默认 FULL（写量小，断电不丢已提交事务更重要）。
    this.db.exec(
      "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA cache_size=-8000; PRAGMA temp_store=MEMORY;",
    );
  }

  private stmtOf = (sql: string): Stmt => {
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      if (this.stmtCache.size >= 256) this.stmtCache.clear();
      stmt = this.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  };

  prepare(sql: string): DbStatement {
    return new Prepared(this.stmtOf, sql);
  }

  async batch(stmts: DbStatement[]): Promise<unknown[]> {
    const out: unknown[] = [];
    this.db.exec("BEGIN");
    try {
      for (const s of stmts) out.push((s as Prepared).runSync());
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return out;
  }

  /** 启动时建表用（schema.sql 全量 IF NOT EXISTS，可重复执行） */
  execSync(sql: string): void {
    this.db.exec(sql);
  }
}
