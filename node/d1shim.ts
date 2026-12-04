// D1 接口的 node:sqlite 实现：Cronhub 服务端代码零改动跑在普通 Node 上。
// 只实现代码实际用到的子集：prepare/bind/all/first/run、batch、exec。
// 语义对齐 D1：all→{results,meta}，run→{meta:{changes,last_row_id}}，
// first→首行或 null，batch 在单个事务里顺序执行并返回每条结果。
import { DatabaseSync } from "node:sqlite";

type Param = null | number | string | bigint | Uint8Array;

function normParams(params: unknown[]): Param[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === "boolean") return p ? 1 : 0;
    if (p instanceof ArrayBuffer) return new Uint8Array(p);
    return p as Param;
  });
}

class Prepared {
  constructor(
    private db: DatabaseSync,
    readonly sql: string,
    readonly params: Param[] = [],
  ) {}

  bind(...params: unknown[]): Prepared {
    return new Prepared(this.db, this.sql, normParams(params));
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: true; meta: object }> {
    const rows = this.db.prepare(this.sql).all(...this.params) as T[];
    return { results: rows, success: true, meta: {} };
  }

  async first<T = Record<string, unknown>>(col?: string): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...this.params) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (col !== undefined) return (row[col] ?? null) as T;
    return row as T;
  }

  async run(): Promise<{ success: true; meta: { changes: number; last_row_id: number } }> {
    const stmt = this.db.prepare(this.sql);
    // RETURNING 语句走 run() 时 D1 仍执行写入；node:sqlite 的 run() 同样可用
    const r = stmt.run(...this.params);
    return {
      success: true,
      meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
    };
  }

  /** batch 内部用：同步执行并返回与 D1 batch 元素同形的結果 */
  runSync(): { results: unknown[]; success: true; meta: { changes: number; last_row_id: number } } {
    const stmt = this.db.prepare(this.sql);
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

export class D1Shim {
  private db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
  }

  prepare(sql: string): Prepared {
    return new Prepared(this.db, sql);
  }

  async batch(stmts: Prepared[]): Promise<unknown[]> {
    const out: unknown[] = [];
    this.db.exec("BEGIN");
    try {
      for (const s of stmts) out.push(s.runSync());
      this.db.exec("COMMIT");
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
    return out;
  }

  async exec(sql: string): Promise<{ count: number }> {
    this.db.exec(sql);
    return { count: 0 };
  }

  /** 启动时建表用（schema.sql 全量 IF NOT EXISTS，可重复执行） */
  execSync(sql: string): void {
    this.db.exec(sql);
  }
}
