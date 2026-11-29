import { Request, Response } from "express";
import {
  ApiKeyRecord,
  ApiKeyScope,
  ApiKeyType,
  computeConnectionState,
  DEFAULT_SDK_SCOPES,
  DEFAULT_SOURCE_SCOPES,
  getRepository
} from "../db";
import { generateApiKey } from "../crypto";
import { isAuthPaused } from "../middleware/auth";

function sanitizeApiKey(key: ApiKeyRecord) {
  return {
    id: key.id,
    projectId: key.projectId,
    name: key.name,
    publicId: key.publicId || null,
    maskedKey: key.maskedKey || "tp_••••",
    keyType: key.keyType || "sdk",
    scopes: key.scopes || DEFAULT_SDK_SCOPES,
    allowedEnvironment: key.allowedEnvironment || null,
    expiresAt: key.expiresAt || null,
    lastUsedAt: key.lastUsedAt || null,
    rotatedFromId: key.rotatedFromId || null,
    createdAt: key.createdAt,
    revokedAt: key.revokedAt || null
  };
}

export async function createProjectHandler(req: Request, res: Response): Promise<void> {
  const { name, environments } = req.body || {};
  const ownerId = req.user!.id;

  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "BadRequest", message: "Project name is required." });
    return;
  }

  try {
    const repo = getRepository();
    const project = await repo.createProject(name.trim(), ownerId, undefined, req.user?.email);
    if (Array.isArray(environments) && environments.length > 0) {
      await repo.updateProject(project.id, { environments: environments.map(String) });
    }

    const { rawKey, keyHash, publicId, maskedKey } = generateApiKey("tp_live");
    const createdKey = await repo.createApiKey(project.id, keyHash, "Default SDK Key", {
      publicId,
      maskedKey,
      keyType: "sdk",
      scopes: DEFAULT_SDK_SCOPES,
      actorUserId: ownerId
    });

    res.status(201).json({
      project,
      initialApiKey: rawKey, // Only shown once
      initialKeyMetadata: sanitizeApiKey(createdKey)
    });
  } catch (err: unknown) {
    console.error("[Projects] Error creating project:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to create project." });
  }
}

export async function listProjectsHandler(req: Request, res: Response): Promise<void> {
  const ownerId = req.user!.id;
  try {
    const repo = getRepository();
    let projects = await repo.listProjectsByOwner(ownerId, req.user?.email);
    if (projects.length === 0 && isAuthPaused()) {
      let defaultProj = await repo.findProjectByIdAndOwner("proj_dev_testing", ownerId);
      if (!defaultProj) {
        defaultProj = await repo.createProject("TracePilot Demo Project", ownerId, "proj_dev_testing", req.user?.email);
      }
      projects = [defaultProj];
    }

    const now = new Date();
    const enriched = await Promise.all(
      projects.map(async (p) => {
        const [services, instances, incidents, keys] = await Promise.all([
          repo.listServicesByProject(p.id),
          repo.listInstancesByProject(p.id),
          repo.listIncidents({ projectId: p.id, limit: 200 }),
          repo.listApiKeys(p.id)
        ]);
        const states = instances.map((i) => computeConnectionState(i.lastHeartbeatAt, now));
        const connectionState = states.includes("connected")
          ? "connected"
          : states.includes("delayed")
          ? "delayed"
          : states.includes("offline")
          ? "offline"
          : "awaiting";
        return {
          ...p,
          connectionState,
          serviceCount: services.length,
          instanceCount: instances.length,
          connectedInstances: states.filter((s) => s === "connected").length,
          openIncidents: incidents.filter((i) => i.status !== "resolved").length,
          activeKeyCount: keys.filter((k) => !k.revokedAt && (!k.expiresAt || new Date(k.expiresAt) > now)).length
        };
      })
    );

    res.status(200).json({ data: enriched });
  } catch (err: unknown) {
    console.error("[Projects] Error listing projects:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to list projects." });
  }
}

export async function getProjectByIdHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);

    if (!access) {
      if (isAuthPaused() && projectId === "proj_dev_testing") {
        const devProj = await repo.createProject("TracePilot Demo Project", user.id, "proj_dev_testing", user.email);
        res.status(200).json({ data: devProj });
        return;
      }
      res.status(404).json({ error: "NotFound", message: "Project not found." });
      return;
    }

    res.status(200).json({ data: access.project, role: access.role });
  } catch (err: unknown) {
    console.error("[Projects] Error getting project:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to get project." });
  }
}

export async function listApiKeysHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(403).json({ error: "Forbidden", message: "Not authorized to view project API keys." });
      return;
    }

    const [keys, audits] = await Promise.all([
      repo.listApiKeys(projectId),
      repo.listCredentialAudits(projectId)
    ]);

    res.status(200).json({
      data: keys.map(sanitizeApiKey),
      audits
    });
  } catch (err: unknown) {
    console.error("[Projects] Error listing API keys:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to list API keys." });
  }
}

export async function createApiKeyHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  const { name, keyType, scopes, allowedEnvironment, expiresInDays } = req.body || {};

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access) {
      res.status(404).json({ error: "NotFound", message: "Project not found." });
      return;
    }
    if (access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can create API keys." });
      return;
    }

    const resolvedType: ApiKeyType = keyType === "source" ? "source" : "sdk";
    const resolvedScopes: ApiKeyScope[] = Array.isArray(scopes) && scopes.length > 0
      ? scopes
      : resolvedType === "source"
      ? [...DEFAULT_SOURCE_SCOPES]
      : [...DEFAULT_SDK_SCOPES];

    // Enforce credential separation: sdk keys cannot request ingest:source
    if (resolvedType === "sdk" && resolvedScopes.includes("ingest:source")) {
      res.status(400).json({ error: "BadRequest", message: "SDK keys cannot include 'ingest:source' scope." });
      return;
    }

    let expiresAt: Date | null = null;
    if (typeof expiresInDays === "number" && expiresInDays > 0) {
      expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);
    }

    const prefix = resolvedType === "source" ? "tp_src" : "tp_live";
    const { rawKey, keyHash, publicId, maskedKey } = generateApiKey(prefix);
    const apiKeyRecord = await repo.createApiKey(projectId, keyHash, name || "New Key", {
      publicId,
      maskedKey,
      keyType: resolvedType,
      scopes: resolvedScopes,
      allowedEnvironment: typeof allowedEnvironment === "string" && allowedEnvironment.trim() ? allowedEnvironment.trim() : null,
      expiresAt,
      actorUserId: user.id
    });

    res.status(201).json({
      data: sanitizeApiKey(apiKeyRecord),
      key: rawKey // IMPORTANT: Show only once
    });
  } catch (err: unknown) {
    console.error("[Projects] Error creating API key:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to create API key." });
  }
}

export async function rotateApiKeyHandler(req: Request, res: Response): Promise<void> {
  const { projectId, keyId } = req.params;
  const user = req.user!;
  const { name, expiresInDays } = req.body || {};

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can rotate API keys." });
      return;
    }

    const existing = await repo.findApiKeyById(projectId, keyId);
    if (!existing || existing.revokedAt) {
      res.status(404).json({ error: "NotFound", message: "Active API key not found." });
      return;
    }

    const prefix = existing.keyType === "source" ? "tp_src" : "tp_live";
    const { rawKey, keyHash, publicId, maskedKey } = generateApiKey(prefix);
    const expiresAt = typeof expiresInDays === "number" && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : undefined;

    const rotated = await repo.rotateApiKey(
      projectId,
      keyId,
      {
        keyHash,
        publicId,
        maskedKey,
        name: typeof name === "string" && name.trim() ? name.trim() : undefined,
        expiresAt
      },
      user.id
    );

    if (!rotated) {
      res.status(404).json({ error: "NotFound", message: "API key not found or already revoked." });
      return;
    }

    res.status(201).json({
      data: sanitizeApiKey(rotated),
      key: rawKey, // Shown once
      revokedKeyId: keyId
    });
  } catch (err: unknown) {
    console.error("[Projects] Error rotating API key:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to rotate API key." });
  }
}

export async function revokeApiKeyHandler(req: Request, res: Response): Promise<void> {
  const { projectId, keyId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can revoke API keys." });
      return;
    }

    const success = await repo.revokeApiKey(projectId, keyId, user.id);
    if (!success) {
      res.status(404).json({ error: "NotFound", message: "API key not found or already revoked." });
      return;
    }

    res.status(200).json({ success: true, message: "API key revoked successfully." });
  } catch (err: unknown) {
    console.error("[Projects] Error revoking API key:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to revoke API key." });
  }
}

export async function updateProjectHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  const { name, environments, retentionDays } = req.body || {};

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access && access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can update project settings." });
      return;
    }

    const updated = await repo.updateProject(projectId, {
      name: typeof name === "string" && name.trim() ? name.trim() : undefined,
      environments: Array.isArray(environments) ? environments.map(String) : undefined,
      retentionDays: typeof retentionDays === "number" && retentionDays > 0 ? retentionDays : undefined
    });

    if (!updated) {
      res.status(404).json({ error: "NotFound", message: "Project not found." });
      return;
    }

    res.json({ message: "Project updated successfully", data: updated });
  } catch (err: unknown) {
    console.error("[Projects] Error updating project:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to update project." });
  }
}

export async function listProjectMembersHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }

    const members = await repo.listProjectMembers(projectId);
    res.json({ data: members, total: members.length });
  } catch (err: unknown) {
    console.error("[Projects] Error listing members:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to list project members." });
  }
}

export async function addProjectMemberHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;
  const { email, role } = req.body || {};

  if (!email || typeof email !== "string" || !email.includes("@")) {
    res.status(400).json({ error: "BadRequest", message: "A valid email address is required." });
    return;
  }

  const validRole = role === "owner" || role === "admin" || role === "member" ? role : "member";

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access && access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can add project members." });
      return;
    }

    const member = await repo.addProjectMember(projectId, email, validRole);
    res.status(201).json({ message: "Member added successfully", data: member });
  } catch (err: unknown) {
    console.error("[Projects] Error adding member:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to add member." });
  }
}

export async function removeProjectMemberHandler(req: Request, res: Response): Promise<void> {
  const { projectId, memberId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access && access.role === "member") {
      res.status(403).json({ error: "Forbidden", message: "Only owners or admins can remove members." });
      return;
    }

    const success = await repo.removeProjectMember(projectId, memberId);
    if (!success) {
      res.status(400).json({ error: "BadRequest", message: "Cannot remove member: either not found or cannot remove the last owner." });
      return;
    }

    res.json({ success: true, message: "Member removed successfully." });
  } catch (err: any) {
    if (err.message && err.message.includes("last owner")) {
      res.status(400).json({ error: "BadRequest", message: err.message });
      return;
    }
    console.error("[Projects] Error removing member:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to remove member." });
  }
}

export async function getProjectOnboardingHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }

    const project = access?.project;
    const [evidence, jobs, services, instances] = await Promise.all([
      repo.listCodeEvidence(projectId),
      repo.listIngestionJobs(projectId),
      repo.listServicesByProject(projectId),
      repo.listInstancesByProject(projectId)
    ]);

    const uniqueFiles = new Set(evidence.map((e) => e.filePath));
    const latestJob = jobs
      .filter((j) => j.status === "completed")
      .sort((a, b) => new Date(b.completedAt || b.createdAt).getTime() - new Date(a.completedAt || a.createdAt).getTime())[0];

    const serviceSlug = project?.name?.toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "my-service";

    res.json({
      data: {
        projectId,
        name: project?.name || "TracePilot Project",
        sdkInstallation: {
          npm: "npm install @neeravgoyal/tracepilot-sdk",
          pnpm: "pnpm add @neeravgoyal/tracepilot-sdk",
          yarn: "yarn add @neeravgoyal/tracepilot-sdk"
        },
        sdkSnippet: `import { init, captureException } from '@neeravgoyal/tracepilot-sdk';\n\ninit({\n  apiKey: process.env.TRACEPILOT_API_KEY,\n  endpoint: process.env.TRACEPILOT_ENDPOINT,\n  serviceName: '${serviceSlug}',\n  environment: 'production',\n  release: '1.0.0'\n});`,
        connectedServicesCount: services.length,
        connectedInstancesCount: instances.length,
        ragStatus: {
          embeddingModel: process.env.OPENROUTER_EMBEDDING_MODEL || "nvidia/nemotron-3.5-embed-8b:free",
          targetDimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1024),
          observedDimensions: Number(process.env.EMBEDDING_DIMENSIONS || 1024),
          diagnosisModel: process.env.OPENROUTER_MODEL || "nvidia/nemotron-3-ultra-550b-a55b:free",
          activeCollection: process.env.QDRANT_CODE_COLLECTION || "tracepilot_code_v2",
          status: evidence.length > 0 ? "ready" : "not_indexed",
          totalFiles: uniqueFiles.size,
          totalChunks: evidence.length,
          lastVerifiedAt: latestJob?.completedAt ? new Date(latestJob.completedAt).toISOString() : null
        }
      }
    });
  } catch (err: unknown) {
    console.error("[Projects] Error getting onboarding status:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to retrieve onboarding status." });
  }
}

export async function deleteProjectHandler(req: Request, res: Response): Promise<void> {
  const { projectId } = req.params;
  const user = req.user!;

  try {
    const repo = getRepository();
    const access = await repo.findProjectAccess(projectId, user.id, user.email);
    if (!access && !isAuthPaused()) {
      res.status(404).json({ error: "NotFound", message: "Project not found or unauthorized." });
      return;
    }
    if (access && access.role !== "owner") {
      res.status(403).json({ error: "Forbidden", message: "Only the project owner can delete a project." });
      return;
    }

    const deleted = await repo.deleteProject(projectId);
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Project not found." });
      return;
    }

    res.json({ success: true, message: `Project ${projectId} and associated telemetry deleted successfully.` });
  } catch (err: unknown) {
    console.error("[Projects] Error deleting project:", err);
    res.status(500).json({ error: "InternalServerError", message: "Failed to delete project." });
  }
}
