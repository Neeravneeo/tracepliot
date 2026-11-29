import { afterEach, describe, expect, it, vi } from "vitest";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

describe("Neon token authentication", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  it("accepts verified tokens and rejects a wrong audience", async () => {
    const { publicKey, privateKey } = await generateKeyPair("EdDSA");
    const key = { ...await exportJWK(publicKey), kid: "test", alg: "EdDSA" };
    vi.doMock("jose", async (importOriginal) => {
      const actual = await importOriginal<typeof import("jose")>();
      return { ...actual, createRemoteJWKSet: () => actual.createLocalJWKSet({ keys: [key] }) };
    });
    process.env.NEON_AUTH_BASE_URL = "https://auth.example.test";
    process.env.NEON_AUTH_JWKS_URL = "https://auth.example.test/jwks";
    const user = { id: "neon:123", email: "person@example.com", passwordHash: "!neon-auth", createdAt: new Date(), updatedAt: new Date() };
    vi.doMock("./db", () => ({ getPrismaClient: () => ({ user: { findUnique: vi.fn().mockResolvedValue(user) } }) }));
    const { authenticateNeonUser } = await import("./neon-auth");
    const makeToken = (aud: string) => new SignJWT({ email: user.email, emailVerified: true }).setProtectedHeader({ alg: "EdDSA", kid: "test" }).setSubject("123").setIssuer("https://auth.example.test").setAudience(aud).setExpirationTime("5m").sign(privateKey);
    expect((await authenticateNeonUser(await makeToken("https://auth.example.test")))?.id).toBe(user.id);
    await expect(authenticateNeonUser(await makeToken("https://wrong.example.test"))).rejects.toThrow();
    const unverified = await new SignJWT({ email: user.email, emailVerified: false })
      .setProtectedHeader({ alg: "EdDSA", kid: "test" }).setSubject("123")
      .setIssuer("https://auth.example.test").setAudience("https://auth.example.test")
      .setExpirationTime("5m").sign(privateKey);
    expect(await authenticateNeonUser(unverified)).toBeNull();
  });
});
