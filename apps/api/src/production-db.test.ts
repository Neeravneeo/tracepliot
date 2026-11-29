import { describe, expect, it, vi } from "vitest";
import { PrismaTracePilotRepository } from "./db";

describe("production database failures", () => {
  it("does not create a temporary account when PostgreSQL fails", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const prisma = { user: { create: vi.fn().mockRejectedValue(new Error("database unavailable")) } };
      const repo = new PrismaTracePilotRepository(prisma as never);
      await expect(repo.createUser("person@example.com", "hash")).rejects.toThrow("database unavailable");
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
