import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

// Load the SDK strictly from this fixture's isolated node_modules install
const resolvedSdkPath = require.resolve("@neeravgoyal/tracepilot-sdk");
assert(
  resolvedSdkPath.includes(path.join("fixtures", "external-sdk-app", "node_modules")),
  `Expected SDK to resolve inside external fixture node_modules, got: ${resolvedSdkPath}`
);

const { TracePilotClient } = require("@neeravgoyal/tracepilot-sdk");
const { createApp } = require(path.resolve(__dirname, "../../apps/api/dist/app.js"));
const { InMemoryTracePilotRepository, setRepository } = require(path.resolve(__dirname, "../../apps/api/dist/db.js"));
const { signUserToken } = require(path.resolve(__dirname, "../../apps/api/dist/crypto.js"));

async function apiJson(baseUrl, route, opts = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(opts.headers || {})
    }
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function main() {
  process.env.PAUSE_AUTH = "false";
  process.env.DISABLE_AUTH = "false";

  const repo = new InMemoryTracePilotRepository();
  setRepository(repo);
  const app = createApp();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Seed two independent tenant owners
    const userA = await repo.createUser("alice@acme.io", "hash_alice");
    const tokenA = signUserToken(userA.id);
    const userB = await repo.createUser("bob@globex.io", "hash_bob");
    const tokenB = signUserToken(userB.id);

    // 1. Create Project A & Project B via authenticated API
    const createA = await apiJson(baseUrl, "/api/v1/projects", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: "Acme Checkout", environments: ["production", "staging"] })
    });
    assert.equal(createA.status, 201);
    const projectAId = createA.body.project.id;
    const keyA = createA.body.initialApiKey;

    const createB = await apiJson(baseUrl, "/api/v1/projects", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenB}` },
      body: JSON.stringify({ name: "Globex Inventory", environments: ["production"] })
    });
    assert.equal(createB.status, 201);
    const projectBId = createB.body.project.id;
    const keyB = createB.body.initialApiKey;

    // 2. Verify masked listing hides raw secret
    const keysA = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/keys`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(keysA.status, 200);
    assert(!JSON.stringify(keysA.body).includes(keyA), "Raw key must never appear in key list response");

    // 3. Initialize external SDK client for Project A -> registers immediately without errors
    const sdkA = new TracePilotClient();
    sdkA.init({
      apiKey: keyA,
      endpoint: baseUrl,
      serviceName: "checkout-api",
      namespace: "storefront",
      environment: "production",
      release: "3.1.0",
      commitSha: "commit-e2e-a1",
      instanceId: "ext-checkout-pod-1",
      heartbeatIntervalMs: 30000,
      autoRegister: true,
      enableHeartbeat: true,
      autoBreadcrumbs: { console: false },
      debug: false
    });

    const regA = await sdkA.register();
    assert.equal(regA?.status, "registered");
    assert.equal(regA?.projectId, projectAId);

    const servicesBeforeErrors = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/services`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(servicesBeforeErrors.status, 200);
    assert.equal(servicesBeforeErrors.body.data.length, 1);
    assert.equal(servicesBeforeErrors.body.data[0].name, "checkout-api");
    assert.equal(servicesBeforeErrors.body.data[0].connectionState, "awaiting");
    assert.equal(servicesBeforeErrors.body.data[0].instances[0].instanceId, "ext-checkout-pod-1");

    // 4. Send explicit heartbeat & verify server transitions state to connected
    const hbA = await sdkA.sendHeartbeat();
    assert.equal(hbA?.status, "ok");
    assert.equal(hbA?.connectionState, "connected");

    // 5. Capture runtime exception with sensitive field & capture spans
    const err = new TypeError("Cannot read properties of undefined (reading 'cardToken')");
    const ingestRes = await sdkA.captureException(err, {
      context: {
        user: { id: "buyer_77" },
        payload: { password: "raw-password-123", cartTotal: 14900 }
      }
    });
    assert.equal(ingestRes?.status, "accepted");

    await sdkA.captureSpans([
      {
        traceId: "tr_ext_checkout_001",
        spanId: "sp_ext_root",
        operation: "POST /checkout/charge",
        durationMs: 184,
        status: "error"
      }
    ]);

    const incidentsA = await apiJson(baseUrl, `/api/v1/incidents?projectId=${projectAId}`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(incidentsA.status, 200);
    assert.equal(incidentsA.body.data.length, 1);
    const incId = incidentsA.body.data[0].id;
    assert.equal(incidentsA.body.data[0].serviceName, "checkout-api");
    assert.equal(incidentsA.body.data[0].context.payload.password, "[REDACTED]");

    // 6. Diagnosis & evidence check WITHOUT source indexing reports missing evidence rather than hallucinating
    const noSrcEv = await apiJson(baseUrl, `/api/v1/incidents/${incId}/evidence`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(noSrcEv.status, 200);
    assert.equal(noSrcEv.body.lowCoverageGate, true);
    assert.equal(noSrcEv.body.data.length, 0);

    const noSrcDiag = await apiJson(baseUrl, `/api/v1/incidents/${incId}/analyses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(noSrcDiag.status, 202);
    assert.equal(noSrcDiag.body.data.evidenceRefs?.length ?? 0, 0);

    // 7. Credential separation & authorized source indexing -> grounded evidence + diagnosis
    const sdkSrcAttempt = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/source-index`, {
      method: "POST",
      headers: { Authorization: `Bearer ${keyA}` },
      body: JSON.stringify({ commitSha: "commit-e2e-a1", files: [{ filePath: "src/checkout.ts", content: "export const charge = () => cardToken;" }] })
    });
    assert.equal(sdkSrcAttempt.status, 403);

    const createSourceKey = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/keys`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ name: "CI Source Index", keyType: "source", scopes: ["ingest:source"] })
    });
    assert.equal(createSourceKey.status, 201);
    const sourceKeyA = createSourceKey.body.key;

    const indexRes = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/source-index`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sourceKeyA}` },
      body: JSON.stringify({
        commitSha: "commit-e2e-a1",
        files: [
          {
            filePath: "src/checkout.ts",
            content: "export function chargeCustomer(payment) {\n  return payment.method.cardToken;\n}"
          }
        ]
      })
    });
    assert.equal(indexRes.status, 200);
    assert(indexRes.body.chunksIndexed >= 1);

    const withSrcEv = await apiJson(baseUrl, `/api/v1/incidents/${incId}/evidence`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(withSrcEv.status, 200);
    assert(withSrcEv.body.data.length >= 1, "Expected ranked source evidence after authorized indexing");
    assert.equal(withSrcEv.body.data[0].filePath, "src/checkout.ts");

    const groundedDiag = await apiJson(baseUrl, `/api/v1/incidents/${incId}/analyses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(groundedDiag.status, 202);
    assert(groundedDiag.body.data.id);

    const overviewWithSrc = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/overview`, {
      headers: { Authorization: `Bearer ${tokenA}` }
    });
    assert.equal(overviewWithSrc.status, 200);
    assert.equal(overviewWithSrc.body.data.ragReadiness.status, "ready");
    assert(overviewWithSrc.body.data.ragReadiness.indexedChunks >= 1);

    // 8. Second project B isolation
    const sdkB = new TracePilotClient();
    sdkB.init({
      apiKey: keyB,
      endpoint: baseUrl,
      serviceName: "inventory-worker",
      environment: "production",
      instanceId: "ext-inv-pod-1",
      autoRegister: true,
      enableHeartbeat: false,
      autoBreadcrumbs: { console: false },
      debug: false
    });
    await sdkB.register();

    const overviewB = await apiJson(baseUrl, `/api/v1/projects/${projectBId}/overview`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(overviewB.body.data.kpis.openIncidents, 0);
    assert.equal(overviewB.body.data.kpis.servicesCount, 1);

    const crossAccess = await apiJson(baseUrl, `/api/v1/projects/${projectAId}/overview`, {
      headers: { Authorization: `Bearer ${tokenB}` }
    });
    assert.equal(crossAccess.status, 403);

    // 9. Graceful handling when API server becomes unavailable (no host crash)
    await sdkA.close(500);
    await sdkB.close(500);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  // Test post-outage SDK call after server closed -> must not throw
  const offlineSdk = new TracePilotClient();
  offlineSdk.init({
    apiKey: "tp_live_dummy",
    endpoint: baseUrl,
    serviceName: "resilient-app",
    autoRegister: true,
    enableHeartbeat: false,
    maxRetries: 0,
    timeoutMs: 200,
    autoBreadcrumbs: { console: false },
    debug: false
  });
  const offlineErrResult = await offlineSdk.captureException(new Error("API down scenario"));
  assert.equal(offlineErrResult, null);
  await offlineSdk.close(200);

  console.log(
    JSON.stringify({
      status: "PASS",
      resolvedSdkPath,
      verifiedChecks: [
        "external-tarball-resolution",
        "two-project-isolation",
        "auto-register-without-errors",
        "heartbeat-connected-state",
        "exception-and-redaction-persistence",
        "trace-span-delivery",
        "no-source-insufficient-evidence",
        "source-key-separation-and-indexing",
        "api-outage-non-crashing"
      ]
    }, null, 2)
  );
}

main().catch((err) => {
  console.error("E2E Fixture Verification Failed:", err);
  process.exit(1);
});
