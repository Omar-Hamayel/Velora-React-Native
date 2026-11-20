import { expect, type APIRequestContext } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

// Isolation contract for every E2E spec that writes data:
//  1. VELORA_MOBILE_EVIDENCE names the fixture folder; its database.txt names a Velora_Mobile_<32 hex> LocalDB.
//  2. VELORA_E2E_BACKEND names the test backend explicitly; there is no default port.
//  3. Before any write, the backend must prove (read-only) that it serves THAT database: its public
//     condition catalog must match the LocalDB rows by id, code and creation second.
export const evidence = process.env.VELORA_MOBILE_EVIDENCE;
export const backend = (process.env.VELORA_E2E_BACKEND ?? "").replace(/\/+$/, "");

export function isolatedDatabase(): string {
  const db = fs.readFileSync(path.join(evidence!, "database.txt"), "utf8").replace(/^﻿/, "").trim();
  if (!/^Velora_Mobile_[a-f0-9]{32}$/.test(db)) throw Error("Not an isolated synthetic database");
  return db;
}

export function sql(query: string): string {
  return execFileSync("sqlcmd", ["-I", "-S", "(localdb)\\MSSQLLocalDB", "-E", "-d", isolatedDatabase(), "-h", "-1", "-W", "-Q", "SET NOCOUNT ON;" + query], { encoding: "utf8" }).trim();
}

/** Full-width variant for JSON results longer than sqlcmd's default 256-character column width. */
function sqlJson<T>(query: string): T {
  const out = execFileSync("sqlcmd", ["-I", "-S", "(localdb)\\MSSQLLocalDB", "-E", "-d", isolatedDatabase(), "-y", "0", "-Q", "SET NOCOUNT ON;" + query], { encoding: "utf8" }).trim();
  return JSON.parse(out) as T;
}

/** Email links point at the backend that sent them. */
export const link = (page: string) =>
  new RegExp(`href=["'](${backend.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\/${page.replace(".", "\\.")}\\?[^"']+)`);

export async function assertIsolatedBackend(request: APIRequestContext): Promise<void> {
  if (!backend) throw Error("Set VELORA_E2E_BACKEND to the isolated test backend URL (e.g. http://127.0.0.1:18091); there is no default.");
  const response = await request.get(backend + "/api/public/diseases");
  expect(response.status(), "isolated backend must answer the public catalog").toBe(200);
  const served = (await response.json() as { id: number; code: string; createdAt: string }[])
    .map(d => ({ id: d.id, code: d.code, createdAt: d.createdAt.slice(0, 19) })).sort((a, b) => a.id - b.id);
  const stored = sqlJson<{ id: number; code: string; createdAt: string }[]>("SELECT (SELECT Id AS id, Code AS code, CONVERT(varchar(19), CreatedAt, 126) AS createdAt FROM Diseases WHERE Code IS NOT NULL AND IsDeleted = 0 ORDER BY Id FOR JSON PATH) AS j");
  expect(served.length, "catalog must not be empty").toBeGreaterThan(0);
  for (const row of served)
    expect(stored, `backend ${backend} does not serve ${isolatedDatabase()} (catalog row ${row.id} differs); refusing to write`).toContainEqual(row);
}
