import { afterEach, describe, expect, it } from "vitest";
import { createSqliteRepository } from "@/lib/db/sqlite";
import type { UsageBatch } from "@/lib/db/repo";

describe("usage batch storage (step 1)", () => {
  const repos: Array<ReturnType<typeof createSqliteRepository>> = [];

  afterEach(async () => {
    while (repos.length) {
      await repos.pop()!.close();
    }
  });

  function batch(overrides: Partial<UsageBatch> = {}): UsageBatch {
    const now = "2026-12-13T10:00:00.000Z";
    return {
      workspaceId: "ws_alpha1234",
      batchId: "b1",
      contractId: "OF-1",
      customerId: "cus_1",
      units: 1200,
      status: "pending",
      error: null,
      createdAt: now,
      updatedAt: now,
      ...overrides,
    };
  }

  async function freshRepo() {
    const repo = createSqliteRepository(":memory:");
    repos.push(repo);
    await repo.ensureSchema();
    return repo;
  }

  it("stores a batch once: the second insert with the same batch ID reports not new", async () => {
    const repo = await freshRepo();
    expect(await repo.insertUsageBatchIfNew(batch())).toBe(true);
    expect(await repo.insertUsageBatchIfNew(batch({ units: 999 }))).toBe(false);

    const stored = await repo.getUsageBatch("ws_alpha1234", "b1");
    expect(stored?.units).toBe(1200);
    expect(stored?.status).toBe("pending");
  });

  it("isolates batches by workspace", async () => {
    const repo = await freshRepo();
    expect(await repo.insertUsageBatchIfNew(batch())).toBe(true);
    expect(await repo.insertUsageBatchIfNew(batch({ workspaceId: "ws_beta56789" }))).toBe(true);
    expect(await repo.getUsageBatch("ws_beta56789", "b1")).not.toBeNull();
    expect(await repo.getUsageBatch("ws_gamma0000", "b1")).toBeNull();
  });

  it("updates status and error, and keeps the stored units", async () => {
    const repo = await freshRepo();
    await repo.insertUsageBatchIfNew(batch());
    await repo.updateUsageBatch("ws_alpha1234", "b1", { status: "failed", error: "Stripe is down" });
    const failed = await repo.getUsageBatch("ws_alpha1234", "b1");
    expect(failed?.status).toBe("failed");
    expect(failed?.error).toBe("Stripe is down");

    await repo.updateUsageBatch("ws_alpha1234", "b1", { status: "sent", error: null });
    const sent = await repo.getUsageBatch("ws_alpha1234", "b1");
    expect(sent?.status).toBe("sent");
    expect(sent?.error).toBeNull();
    expect(sent?.units).toBe(1200);
  });
});
