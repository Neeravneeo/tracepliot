import { createRemoteJWKSet, jwtVerify } from "jose";
import { getPrismaClient } from "./db";

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const keys = baseUrl ? createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL || `${baseUrl}/.well-known/jwks.json`)) : null;

export async function authenticateNeonUser(token: string) {
  if (!baseUrl || !keys) return null;
  const origin = new URL(baseUrl).origin;
  const { payload } = await jwtVerify(token, keys, { algorithms: ["EdDSA"], issuer: origin, audience: origin });
  if (!payload.sub || typeof payload.email !== "string" || payload.emailVerified !== true) return null;
  const prisma = getPrismaClient();
  const id = `neon:${payload.sub}`;
  const existing = await prisma.user.findUnique({ where: { id } });
  if (existing) return existing;
  // Never attach a new external identity to an existing email automatically.
  if (await prisma.user.findUnique({ where: { email: payload.email } })) return null;
  return prisma.user.upsert({ where: { id }, update: {}, create: { id, email: payload.email, passwordHash: "!neon-auth" } });
}
