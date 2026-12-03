import { DatabaseSync } from 'node:sqlite';
import { Pool, types, type PoolClient } from 'pg';

// Parse Postgres BIGINT (OID 20) as JS number so IDs & COUNT(*) match SQLite
types.setTypeParser(20, (val: string) => Number(val));

export interface RunResult {
  changes: number;
  lastInsertRowid: number | string | null;
}

export interface DbClient {
  dialect: 'sqlite' | 'postgres';
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | undefined>;
  run(sql: string, params?: unknown[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * Converts SQLite-style `?` positional placeholders to Postgres `$1, $2, ...`
 * while skipping `?` inside single-quoted string literals.
 */
export function convertPlaceholdersToPg(sql: string): string {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }
  return out;
}

export class SqliteDbClient implements DbClient {
  readonly dialect = 'sqlite' as const;

  constructor(private readonly db: DatabaseSync) {}

  get raw(): DatabaseSync {
    return this.db;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...(params as never[])) as unknown as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    return this.db.prepare(sql).get(...(params as never[])) as unknown as T | undefined;
  }

  async run(sql: string, params: unknown[] = []): Promise<RunResult> {
    const res = this.db.prepare(sql).run(...(params as never[]));
    return {
      changes: Number(res.changes ?? 0),
      lastInsertRowid: res.lastInsertRowid !== undefined ? Number(res.lastInsertRowid) : null,
    };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export class PostgresDbClient implements DbClient {
  readonly dialect = 'postgres' as const;

  constructor(private readonly runner: Pool | PoolClient, private readonly ownsPool = false) {}

  async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const pgSql = convertPlaceholdersToPg(sql);
    const res = await this.runner.query(pgSql, params);
    return res.rows as T[];
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
    const pgSql = convertPlaceholdersToPg(sql);
    const res = await this.runner.query(pgSql, params);
    return res.rows[0] as T | undefined;
  }

  async run(sql: string, params: unknown[] = []): Promise<RunResult> {
    const pgSql = convertPlaceholdersToPg(sql);
    const res = await this.runner.query(pgSql, params);
    const first = res.rows?.[0] as { id?: number | string } | undefined;
    return {
      changes: res.rowCount ?? 0,
      lastInsertRowid: first?.id ?? null,
    };
  }

  async exec(sql: string): Promise<void> {
    await this.runner.query(sql);
  }

  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    if (this.runner instanceof Pool) {
      const client = await this.runner.connect();
      try {
        await client.query('BEGIN');
        const tx = new PostgresDbClient(client, false);
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }
    return fn(this);
  }

  async close(): Promise<void> {
    if (this.ownsPool && 'end' in this.runner) {
      await this.runner.end();
    }
  }
}
