/**
 * B3 · Database factory (owner: agent 002 · D7, AC8).
 * Switches cleanly via DB_DRIVER=sqlite|postgres without touching callers.
 */
import type { Repository } from "@/lib/db/repo";

export type { CompileMeta, Repository, RunnerInternalState, ScenarioCursor, StoredConnection, StoredContract, StoredPlan, StoredRun } from "@/lib/db/repo";
export { toContractSummary, toPublicConnection } from "@/lib/db/repo";

let cachedKey: string | null = null;
let cachedRepoPromise: Promise<Repository> | null = null;

async function buildRepo(driver: string, target: string): Promise<Repository> {
  let repo: Repository;
  if (driver === "sqlite") {
    const { createSqliteRepository } = await import("@/lib/db/sqlite");
    repo = createSqliteRepository(target);
  } else if (driver === "postgres") {
    const { createPostgresRepository } = await import("@/lib/db/postgres");
    repo = createPostgresRepository(target);
  } else {
    throw new Error(`Unsupported DB_DRIVER "${driver}". Use "postgres" or "sqlite".`);
  }
  await repo.ensureSchema();
  return repo;
}

export async function getRepo(): Promise<Repository> {
  const driver = (process.env.DB_DRIVER || "postgres").trim().toLowerCase();
  const target =
    driver === "sqlite"
      ? process.env.SQLITE_PATH || "./data/owlditor.db"
      : process.env.DATABASE_URL || "postgres://localhost:5432/owlditor";
  const key = `${driver}::${target}`;

  if (!cachedRepoPromise || cachedKey !== key) {
    cachedKey = key;
    cachedRepoPromise = buildRepo(driver, target).catch((err) => {
      cachedRepoPromise = null;
      cachedKey = null;
      throw err;
    });
  }
  return cachedRepoPromise;
}

export async function resetRepoForTests(): Promise<void> {
  if (cachedRepoPromise) {
    const repo = await cachedRepoPromise.catch(() => null);
    if (repo) await repo.close();
  }
  cachedRepoPromise = null;
  cachedKey = null;
}
