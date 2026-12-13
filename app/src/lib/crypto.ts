/**
 * B4 · WebCrypto AES-256-GCM secret encryption + HMAC-SHA256 workspace cookie signing (owner: agent 002 · KB §8, AC7).
 * Uses only WebCrypto (`globalThis.crypto.subtle`) so it runs identically on Node.js and Cloudflare Workers.
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64Url(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

async function getRawKeyBytes(envVar: string, fallbackEnvVar?: string): Promise<ArrayBuffer> {
  const raw = (process.env[envVar] || (fallbackEnvVar ? process.env[fallbackEnvVar] : "") || "").trim();
  if (!raw) {
    throw new Error(`Missing required secret env var ${envVar}. Set a 32-byte base64 key in .env.`);
  }
  // Accept standard 32-byte base64; fall back to SHA-256 of passphrase if length differs.
  try {
    const decoded = fromB64Url(raw.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
    if (decoded.byteLength === 32) return toArrayBuffer(decoded);
  } catch {
    // treat as passphrase below
  }
  return globalThis.crypto.subtle.digest("SHA-256", enc.encode(raw));
}

async function getAesKey(usage: KeyUsage): Promise<CryptoKey> {
  const keyBytes = await getRawKeyBytes("ENCRYPTION_KEY");
  return globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, [usage]);
}

async function getHmacKey(usage: KeyUsage): Promise<CryptoKey> {
  const keyBytes = await getRawKeyBytes("WORKSPACE_COOKIE_SECRET", "ENCRYPTION_KEY");
  return globalThis.crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

export async function encryptSecret(plaintext: string): Promise<string> {
  const key = await getAesKey("encrypt");
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(
    await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext)),
  );
  return `v1.${toB64Url(iv)}.${toB64Url(cipher)}`;
}

export async function decryptSecret(token: string): Promise<string> {
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    throw new Error("Invalid encrypted secret format");
  }
  const key = await getAesKey("decrypt");
  const iv = fromB64Url(parts[1]);
  const cipher = fromB64Url(parts[2]);
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(cipher),
  );
  return dec.decode(plain);
}

export async function signWorkspaceId(workspaceId: string): Promise<string> {
  const key = await getHmacKey("sign");
  const sig = new Uint8Array(await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(workspaceId)));
  return `${workspaceId}.${toB64Url(sig)}`;
}

export async function verifyWorkspaceToken(token: string | undefined | null): Promise<string | null> {
  if (!token) return null;
  const idx = token.lastIndexOf(".");
  if (idx <= 0) return null;
  const workspaceId = token.slice(0, idx);
  const sigB64 = token.slice(idx + 1);
  if (!/^ws_[A-Za-z0-9_-]{8,}$/.test(workspaceId)) return null;
  try {
    const key = await getHmacKey("verify");
    const sig = fromB64Url(sigB64);
    const ok = await globalThis.crypto.subtle.verify("HMAC", key, toArrayBuffer(sig), enc.encode(workspaceId));
    return ok ? workspaceId : null;
  } catch {
    return null;
  }
}
