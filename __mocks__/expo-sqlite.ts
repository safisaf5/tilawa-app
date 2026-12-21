/// <reference types="node" />
/** Test double for expo-sqlite's synchronous API over Node's built-in sqlite, in memory. */
import { DatabaseSync } from "node:sqlite";

type Param = string | number | null;

export function openDatabaseSync() {
  const db = new DatabaseSync(":memory:");
  return {
    execSync: (sql: string) => db.exec(sql),
    runSync: (sql: string, ...params: Param[]) => db.prepare(sql).run(...params),
    getAllSync: <T>(sql: string, ...params: Param[]) => db.prepare(sql).all(...params) as T[],
    getFirstSync: <T>(sql: string, ...params: Param[]) => (db.prepare(sql).get(...params) ?? null) as T | null,
  };
}
