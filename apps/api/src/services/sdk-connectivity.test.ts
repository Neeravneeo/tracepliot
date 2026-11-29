import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { signUserToken, verifyApiKeyHash } from "../crypto";
import {
  InMemoryTracePilotRepository,
  computeConnectionState,
  setRepository
} from "../db";

describe("Part 5 — SDK Auto-Registration, Heartbeat States, Key Lifecycle & Tenant Isolation", () => {
  let app: ReturnType<typeof createApp>;
  let repo: InMemoryTracePilotRepository;
  let ownerAToken: string;
  let ownerAId: string;
  let ownerBToken: string;
  let ownerBId: string;
  let memberAToken: string;
  let memberAId: string;

  beforeEach(async () => {
    process.env.PAUSE_AUTH = "false";
    process.env.DISABLE_AUTH = "false";

    repo = new InMemoryTracePilotRepository();
    setRepository(repo);

    const userA = await repo.createUser("owner.a@tracepilot.dev", "hash_a");
    ownerAId = userA.id;
    ownerAToken = signUserToken(userA.id);

    const userB = await repo.createUser("owner.b@tracepilot.dev", "hash_b");
    ownerBId = userB.id;
    ownerBToken = signUserToken(userB.id);

    const memberUser = await repo.createUser("member.a@tracepilot.dev", "hash_m");
    memberAId = memberUser.id;
    memberAToken = signUserToken(memberUser.id);

    app = createApp();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("enforces HMAC key generation, masking, rotation, revocation, expiry, env restriction and credential separation", async () => {
    // 1. Create Project A -> receives one-time raw key
    const createRes = await request(app)
      .post("/api/v1/projects")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Payments Core", environments: ["production", "staging"] });

    expect(createRes.status).toBe(201);
    const projectId = createRes.body.project.id;
    const rawKey1 = createRes.body.initialApiKey as string;
    expect(rawKey1.startsWith("tp_live_")).toBe(true);
    expect(createRes.body.initialKeyMetadata.maskedKey).toBeDefined();
    expect(createRes.body.initialKeyMetadata.maskedKey).not.toBe(rawKey1);

    // 2. Listing keys never exposes raw secret, includes audit record
    const listRes = await request(app)
      .get(`/api/v1/projects/${projectId}/keys`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].maskedKey).toMatch(/•{4,}/);
    expect(JSON.stringify(listRes.body)).not.toContain(rawKey1);
    expect(listRes.body.audits.some((a: any) => a.action === "created")).toBe(true);

    // 3. Stored verifier uses HMAC-SHA-256 and never stores raw key
    const storedKey = await repo.findApiKeyById(projectId, listRes.body.data[0].id);
    expect(storedKey?.keyHash).not.toBe(rawKey1);
    expect(verifyApiKeyHash(rawKey1, storedKey!.keyHash)).toBe(true);

    // 4. Add member role to Project A -> member cannot create or rotate keys (403)
    await repo.addProjectMember(projectId, "member.a@tracepilot.dev", "member", memberAId);
    const memberCreateRes = await request(app)
      .post(`/api/v1/projects/${projectId}/keys`)
      .set("Authorization", `Bearer ${memberAToken}`)
      .send({ name: "Member Key Attempt" });
    expect(memberCreateRes.status).toBe(403);

    // 5. Rotate key -> new key works immediately and old key is immediately rejected (401)
    const rotateRes = await request(app)
      .post(`/api/v1/projects/${projectId}/keys/${storedKey!.id}/rotate`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Rotated Primary Key" });
    expect(rotateRes.status).toBe(201);
    const rotatedKey = rotateRes.body.key as string;
    expect(rotatedKey).not.toBe(rawKey1);

    const oldKeyReg = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${rawKey1}`)
      .send({ serviceName: "checkout", environment: "production" });
    expect(oldKeyReg.status).toBe(401);

    const rotatedKeyReg = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${rotatedKey}`)
      .send({ serviceName: "checkout", environment: "production", instanceId: "pod-1" });
    expect(rotatedKeyReg.status).toBe(200);
    expect(rotatedKeyReg.body.projectId).toBe(projectId);

    // 6. Anti-spoofing: supplying a different projectId in request body is rejected (403)
    const spoofRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${rotatedKey}`)
      .send({ projectId: "proj_other_victim", serviceName: "checkout", environment: "production" });
    expect(spoofRes.status).toBe(403);

    // 7. Environment-restricted key rejects mismatched environment
    const stagingKeyRes = await request(app)
      .post(`/api/v1/projects/${projectId}/keys`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Staging Only", allowedEnvironment: "staging" });
    expect(stagingKeyRes.status).toBe(201);
    const stagingKey = stagingKeyRes.body.key as string;

    const wrongEnvRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${stagingKey}`)
      .send({ serviceName: "checkout", environment: "production" });
    expect(wrongEnvRes.status).toBe(403);

    const rightEnvRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${stagingKey}`)
      .send({ serviceName: "checkout", environment: "staging", instanceId: "pod-stg-1" });
    expect(rightEnvRes.status).toBe(200);

    // 8. Expired key is rejected (401)
    const expiredRes = await request(app)
      .post(`/api/v1/projects/${projectId}/keys`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Expired Key", expiresInDays: 1 });
    const expiredKey = expiredRes.body.key as string;
    const expRecord = await repo.findApiKeyWithProject(expiredKey);
    expRecord!.apiKey.expiresAt = new Date(Date.now() - 10_000);

    const useExpiredRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${expiredKey}`)
      .send({ serviceName: "checkout", environment: "production" });
    expect(useExpiredRes.status).toBe(401);

    // 9. Credential separation: SDK key cannot call /source-index (403); source key cannot call /sdk/register (403)
    const sdkOnSourceRes = await request(app)
      .post(`/api/v1/projects/${projectId}/source-index`)
      .set("Authorization", `Bearer ${rotatedKey}`)
      .send({ files: [{ filePath: "src/app.ts", content: "console.log(1);" }] });
    expect(sdkOnSourceRes.status).toBe(403);

    const srcKeyRes = await request(app)
      .post(`/api/v1/projects/${projectId}/keys`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "CI Source Index Key", keyType: "source", scopes: ["ingest:source"] });
    expect(srcKeyRes.status).toBe(201);
    const sourceKey = srcKeyRes.body.key as string;

    const srcOnSdkRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${sourceKey}`)
      .send({ serviceName: "checkout", environment: "production" });
    expect(srcOnSdkRes.status).toBe(403);

    // 10. Revoked key is rejected immediately & Project B cannot access Project A resources
    const revokeRes = await request(app)
      .delete(`/api/v1/projects/${projectId}/keys/${stagingKeyRes.body.data.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(revokeRes.status).toBe(200);

    const useRevokedRes = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${stagingKey}`)
      .send({ serviceName: "checkout", environment: "staging" });
    expect(useRevokedRes.status).toBe(401);

    const crossTenantRes = await request(app)
      .get(`/api/v1/projects/${projectId}/services`)
      .set("Authorization", `Bearer ${ownerBToken}`);
    expect(crossTenantRes.status).toBe(403);
  });

  it("handles idempotent SDK registration, heartbeat state transitions, event deduplication and two-tenant isolation", async () => {
    // Setup Project A & Project B
    const pARes = await request(app)
      .post("/api/v1/projects")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Tenant A App" });
    const pBRes = await request(app)
      .post("/api/v1/projects")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ name: "Tenant B App" });

    const projectAId = pARes.body.project.id;
    const keyA = pARes.body.initialApiKey as string;
    const projectBId = pBRes.body.project.id;
    const keyB = pBRes.body.initialApiKey as string;

    // 1. Register before any errors exist -> project dashboard shows connected service without needing exceptions
    const reg1 = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${keyA}`)
      .send({
        serviceName: "orders-api",
        namespace: "commerce",
        environment: "production",
        instanceId: "orders-pod-01",
        sdkVersion: "0.1.0",
        release: "1.4.2",
        commitSha: "deadbeef",
        runtime: { language: "javascript", version: "v20.11.0", platform: "linux", arch: "x64" }
      });
    expect(reg1.status).toBe(200);
    expect(reg1.body.connectionState).toBe("connected");

    const listedProjects = await request(app)
      .get("/api/v1/projects")
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(listedProjects.status).toBe(200);
    expect(listedProjects.body.data.find((project: { id: string }) => project.id === projectAId)).toMatchObject({
      connectionState: "connected",
      connectedInstances: 1
    });

    // 2. Duplicate registration with same instanceId is idempotent (does not duplicate service or instance rows)
    const reg2 = await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${keyA}`)
      .send({
        serviceName: "orders-api",
        namespace: "commerce",
        environment: "production",
        instanceId: "orders-pod-01",
        sdkVersion: "0.1.0"
      });
    expect(reg2.status).toBe(200);
    expect(reg2.body.serviceId).toBe(reg1.body.serviceId);
    expect(reg2.body.instanceRecordId).toBe(reg1.body.instanceRecordId);

    const servicesA = await request(app)
      .get(`/api/v1/projects/${projectAId}/services`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(servicesA.status).toBe(200);
    expect(servicesA.body.data).toHaveLength(1);
    expect(servicesA.body.data[0].instances).toHaveLength(1);
    expect(servicesA.body.data[0].connectionState).toBe("connected");

    // 3. Heartbeat on unregistered instance returns 404 InstanceNotRegistered
    const unregHb = await request(app)
      .post("/api/v1/sdk/heartbeat")
      .set("Authorization", `Bearer ${keyA}`)
      .send({ serviceName: "orders-api", environment: "production", instanceId: "missing-pod" });
    expect(unregHb.status).toBe(404);
    expect(unregHb.body.error).toBe("InstanceNotRegistered");

    // 4. Connection state thresholds: awaiting -> connected -> delayed (>90s) -> offline (>300s)
    const baseNow = new Date("2026-11-27T12:00:00.000Z");
    expect(computeConnectionState(null, baseNow)).toBe("awaiting");
    expect(computeConnectionState(new Date(baseNow.getTime() - 30_000), baseNow)).toBe("connected");
    expect(computeConnectionState(new Date(baseNow.getTime() - 120_000), baseNow)).toBe("delayed");
    expect(computeConnectionState(new Date(baseNow.getTime() - 360_000), baseNow)).toBe("offline");

    vi.useFakeTimers();
    vi.setSystemTime(baseNow);
    const hbOk = await request(app)
      .post("/api/v1/sdk/heartbeat")
      .set("Authorization", `Bearer ${keyA}`)
      .send({ serviceName: "orders-api", namespace: "commerce", environment: "production", instanceId: "orders-pod-01" });
    expect(hbOk.status).toBe(200);
    expect(hbOk.body.connectionState).toBe("connected");

    vi.setSystemTime(new Date(baseNow.getTime() + 120_000));
    const delayedRes = await request(app)
      .get(`/api/v1/projects/${projectAId}/services`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(delayedRes.body.data[0].connectionState).toBe("delayed");

    vi.setSystemTime(new Date(baseNow.getTime() + 360_000));
    const offlineRes = await request(app)
      .get(`/api/v1/projects/${projectAId}/services`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(offlineRes.body.data[0].connectionState).toBe("offline");
    vi.useRealTimers();

    // 5. Event delivery + duplicate eventId idempotency + same-fingerprint occurrence increment
    const sharedEvent = {
      eventId: "evt_unique_retry_01",
      eventType: "exception",
      timestamp: new Date().toISOString(),
      environment: "production",
      release: "1.4.2",
      serviceName: "orders-api",
      instanceId: "orders-pod-01",
      runtime: { language: "javascript", version: "v20.11.0" },
      exception: { type: "TypeError", message: "Cannot read properties of undefined", stack: "TypeError: ...\n at charge (src/orders.ts:42:10)" },
      context: { user: { id: "cust_1" } }
    };

    const dupIngest = await request(app)
      .post("/api/v1/ingest/events")
      .set("Authorization", `Bearer ${keyA}`)
      .send({ events: [sharedEvent, sharedEvent] });
    expect(dupIngest.status).toBe(202);
    expect(dupIngest.body.accepted).toBe(2);

    // Distinct eventId with identical exception increments occurrences to 2 cleanly
    await request(app)
      .post("/api/v1/ingest/events")
      .set("Authorization", `Bearer ${keyA}`)
      .send({ ...sharedEvent, eventId: "evt_unique_retry_02" });

    // Tenant B registers its own service & incident; must stay completely isolated from Tenant A
    await request(app)
      .post("/api/v1/sdk/register")
      .set("Authorization", `Bearer ${keyB}`)
      .send({ serviceName: "billing-api", environment: "production", instanceId: "bill-pod-1" });

    const overviewA = await request(app)
      .get(`/api/v1/projects/${projectAId}/overview`)
      .set("Authorization", `Bearer ${ownerAToken}`);
    expect(overviewA.status).toBe(200);
    expect(overviewA.body.data.kpis.openIncidents).toBe(1);
    expect(overviewA.body.data.kpis.totalErrors).toBe(2);
    expect(overviewA.body.data.kpis.servicesCount).toBe(1);

    const overviewB = await request(app)
      .get(`/api/v1/projects/${projectBId}/overview`)
      .set("Authorization", `Bearer ${ownerBToken}`);
    expect(overviewB.status).toBe(200);
    expect(overviewB.body.data.kpis.openIncidents).toBe(0);
    expect(overviewB.body.data.kpis.servicesCount).toBe(1);
    expect(overviewB.body.data.ragReadiness.indexedChunks).toBe(0);
    expect(overviewB.body.data.ragReadiness.status).toBe("not_indexed");
  });
});
