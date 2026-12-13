import { describe, expect, it, beforeEach } from "vitest";
import { decryptSecret, encryptSecret, signWorkspaceId, verifyWorkspaceToken } from "@/lib/crypto";

describe("crypto (B4)", () => {
  beforeEach(() => {
    process.env.ENCRYPTION_KEY = Buffer.from("0123456789abcdef0123456789abcdef").toString("base64");
  });

  it("encrypts and decrypts a Stripe key with AES-256-GCM", async () => {
    const plain = "rk_test_51MockSecretKeyValue1234567890";
    const enc = await encryptSecret(plain);
    expect(enc.startsWith("v1.")).toBe(true);
    expect(enc).not.toContain(plain);
    expect(await decryptSecret(enc)).toBe(plain);
  });

  it("rejects tampered ciphertext", async () => {
    const enc = await encryptSecret("rk_test_abcdef123456");
    const tampered = enc.slice(0, -2) + (enc.endsWith("AA") ? "BB" : "AA");
    await expect(decryptSecret(tampered)).rejects.toThrow();
  });

  it("signs and verifies workspace tokens and rejects tampering", async () => {
    const ws = "ws_1234567890abcdef";
    const tok = await signWorkspaceId(ws);
    expect(await verifyWorkspaceToken(tok)).toBe(ws);
    expect(await verifyWorkspaceToken(tok + "x")).toBeNull();
    expect(await verifyWorkspaceToken("bad_id.sig")).toBeNull();
  });
});
