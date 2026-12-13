/**
 * B5 · Signed anonymous workspace cookie helper (owner: agent 002 · AC7).
 */
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { signWorkspaceId, verifyWorkspaceToken } from "@/lib/crypto";
import { getRepo } from "@/lib/db";

export const WORKSPACE_COOKIE = "owlditor_ws";

export async function resolveWorkspace(): Promise<{ workspaceId: string; isNew: boolean }> {
  const jar = await cookies();
  const existing = await verifyWorkspaceToken(jar.get(WORKSPACE_COOKIE)?.value);
  const repo = await getRepo();
  if (existing) {
    await repo.ensureWorkspace(existing);
    return { workspaceId: existing, isNew: false };
  }
  const workspaceId = `ws_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
  await repo.ensureWorkspace(workspaceId);
  return { workspaceId, isNew: true };
}

export async function withWorkspaceCookie<T>(res: NextResponse<T>, workspaceId: string, isNew: boolean): Promise<NextResponse<T>> {
  if (!isNew) return res;
  const signed = await signWorkspaceId(workspaceId);
  res.cookies.set(WORKSPACE_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
