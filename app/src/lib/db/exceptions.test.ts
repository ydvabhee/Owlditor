import { afterEach, describe, expect, it } from "vitest";
import { createSqliteRepository } from "@/lib/db/sqlite";
import type { ExceptionRecord } from "@/lib/db/repo";

describe("exception queue storage (step 2)", () => {
  const repos: Array<ReturnType<typeof createSqliteRepository>> = [];

  afterEach(async () => {
    while (repos.length) {
      await repos.pop()!.close();
    }
  });

  function exception(overrides: Partial<ExceptionRecord> = {}): ExceptionRecord {
    return {
      workspaceId: "ws_alpha1234",
      contractId: "OF-1",
      invoiceId: "in_1",
      customerId: "cus_1",
      kind: "renewal_failed",
      status: "open",
      amountDue: 3000,
      currency: "usd",
      attemptCount: 1,
      declineCode: "generic_decline",
      failureMessage: "Your card was declined.",
      detectedAt: "2026-12-13T10:00:00.000Z",
      ...overrides,
    };
  }

  async function freshRepo() {
    const repo = createSqliteRepository(":memory:");
    repos.push(repo);
    await repo.ensureSchema();
    return repo;
  }

  it("stores an invoice's exception once", async () => {
    const repo = await freshRepo();
    expect(await repo.insertExceptionIfNew(exception())).toBe(true);
    expect(await repo.insertExceptionIfNew(exception({ amountDue: 1 }))).toBe(false);

    const rows = await repo.listExceptions("ws_alpha1234", "OF-1");
    expect(rows).toHaveLength(1);
    expect(rows[0].amountDue).toBe(3000);
    expect(rows[0].declineCode).toBe("generic_decline");
  });

  it("lists only the exceptions of the given workspace and contract, newest first", async () => {
    const repo = await freshRepo();
    await repo.insertExceptionIfNew(exception({ invoiceId: "in_old", detectedAt: "2026-12-01T00:00:00.000Z" }));
    await repo.insertExceptionIfNew(exception({ invoiceId: "in_new", detectedAt: "2026-12-20T00:00:00.000Z" }));
    await repo.insertExceptionIfNew(exception({ workspaceId: "ws_beta56789", invoiceId: "in_other" }));
    await repo.insertExceptionIfNew(exception({ contractId: "OF-2", invoiceId: "in_contract2" }));

    const rows = await repo.listExceptions("ws_alpha1234", "OF-1");
    expect(rows.map((r) => r.invoiceId)).toEqual(["in_new", "in_old"]);
  });

  it("returns an empty list when nothing has failed", async () => {
    const repo = await freshRepo();
    expect(await repo.listExceptions("ws_alpha1234", "OF-1")).toEqual([]);
  });
});
