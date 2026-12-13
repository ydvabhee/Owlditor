import { afterEach, describe, expect, it } from "vitest";
import { createSqliteRepository } from "@/lib/db/sqlite";
import { SAMPLE_TERMS } from "@/lib/fixtures/sample-terms";
import { SAMPLE_CONTRACT_TEXT } from "@/lib/fixtures/sample-contract";

describe("SQLite Repository (B3 · AC7, AC8)", () => {
  const repos: Array<ReturnType<typeof createSqliteRepository>> = [];

  afterEach(async () => {
    while (repos.length) {
      await repos.pop()!.close();
    }
  });

  it("isolates connections, contracts, and runs by workspaceId (AC7)", async () => {
    const repo = createSqliteRepository(":memory:");
    repos.push(repo);
    await repo.ensureSchema();

    await repo.ensureWorkspace("ws_alpha1234");
    await repo.ensureWorkspace("ws_beta56789");

    await repo.upsertConnection({
      workspaceId: "ws_alpha1234",
      accountId: "acct_alpha",
      accountName: "Alpha Sandbox",
      mode: "sandbox",
      auth: "restricted_key",
      secretEnc: "v1.iv.cipher",
      keyLast4: "1234",
      connectedAt: new Date().toISOString(),
    });

    expect(await repo.getConnection("ws_alpha1234")).toMatchObject({ accountId: "acct_alpha" });
    expect(await repo.getConnection("ws_beta56789")).toBeNull();

    const c = await repo.createContract({
      id: "ctr_1",
      workspaceId: "ws_alpha1234",
      name: "Sample Contract",
      sourceText: SAMPLE_CONTRACT_TEXT,
    });
    expect(c.status).toBe("uploaded");

    // Beta workspace must not see Alpha's contract.
    expect(await repo.getContract("ws_beta56789", "ctr_1")).toBeNull();
    expect(await repo.getLatestContractId("ws_beta56789")).toBeNull();
    expect(await repo.getLatestContractId("ws_alpha1234")).toBe("ctr_1");

    await repo.createContract({
      id: "ctr_2",
      workspaceId: "ws_alpha1234",
      name: "Second Project",
      sourceText: SAMPLE_CONTRACT_TEXT,
    });
    const alphaList = await repo.listContracts("ws_alpha1234");
    expect(alphaList.map((x) => x.id)).toEqual(["ctr_2", "ctr_1"]);
    expect(await repo.listContracts("ws_beta56789")).toEqual([]);

    const approved = await repo.approveContractTerms("ws_alpha1234", "ctr_1", SAMPLE_TERMS);
    expect(approved?.status).toBe("approved");
    expect(approved?.terms?.contractId).toBe("CL-2027-0142");
  });

  it("records webhook event idempotency once", async () => {
    const repo = createSqliteRepository(":memory:");
    repos.push(repo);
    await repo.ensureSchema();

    expect(await repo.recordWebhookEventIfNew("evt_1", "invoice.paid")).toBe(true);
    expect(await repo.recordWebhookEventIfNew("evt_1", "invoice.paid")).toBe(false);
  });
});
