import { Request, Response, NextFunction } from "express";
import { verifyUserToken } from "../crypto";
import { authenticateNeonUser } from "../neon-auth";
import {
  ApiKeyRecord,
  ApiKeyScope,
  ApiKeyType,
  getRepository,
  isDatabaseUnavailableError,
  ProjectRecord,
  UserRecord
} from "../db";

// Extend express Request to include authenticated project, key, and user
declare global {
  namespace Express {
    interface Request {
      project?: ProjectRecord;
      user?: UserRecord;
      apiKey?: ApiKeyRecord;
    }
  }
}

/**
 * Check whether authentication is paused for testing.
 * Can be controlled via environment variable PAUSE_AUTH=true or DISABLE_AUTH=true.
 */
export function isAuthPaused(): boolean {
  return process.env.PAUSE_AUTH === "true" || process.env.DISABLE_AUTH === "true";
}

const DEV_USER: UserRecord = {
  id: "usr_dev_testing",
  email: "developer@tracepilot.dev",
  passwordHash: "dev_pw_hash",
  createdAt: new Date(),
  updatedAt: new Date()
};

const DEV_PROJECT: ProjectRecord = {
  id: "proj_dev_testing",
  name: "Dev Testing Project",
  ownerId: "usr_dev_testing",
  createdAt: new Date(),
  updatedAt: new Date()
};

function extractBearerOrKey(req: Request): string {
  const authHeader = req.headers["authorization"] || "";
  if (authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.headers["x-api-key"]) {
    return String(req.headers["x-api-key"]).trim();
  }
  return "";
}

export function createRequireApiKey(
  requiredScope?: ApiKeyScope,
  requiredType: ApiKeyType = "sdk"
) {
  return async function requireApiKeyMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const rawKey = extractBearerOrKey(req);
    const repo = getRepository();

    if (rawKey) {
      try {
        const match = await repo.findApiKeyWithProject(rawKey);
        if (!match) {
          res.status(401).json({
            error: "Unauthorized",
            message: "Invalid API key."
          });
          return;
        }

        const { apiKey, project } = match;
        if (apiKey.revokedAt) {
          res.status(401).json({
            error: "Unauthorized",
            message: "API key has been revoked."
          });
          return;
        }

        if (apiKey.expiresAt && new Date(apiKey.expiresAt).getTime() <= Date.now()) {
          res.status(401).json({
            error: "Unauthorized",
            message: "API key has expired."
          });
          return;
        }

        const keyType: ApiKeyType = apiKey.keyType || "sdk";
        if (keyType !== requiredType) {
          res.status(403).json({
            error: "Forbidden",
            message: `Credential type '${keyType}' is not permitted for this endpoint.`
          });
          return;
        }

        if (requiredScope) {
          const scopes = apiKey.scopes || [];
          if (!scopes.includes(requiredScope)) {
            res.status(403).json({
              error: "Forbidden",
              message: `API key lacks required scope '${requiredScope}'.`
            });
            return;
          }
        }

        // Prevent body-supplied project spoofing
        const bodyProjectId = req.body?.projectId ? String(req.body.projectId) : undefined;
        if (bodyProjectId && bodyProjectId !== project.id) {
          res.status(403).json({
            error: "Forbidden",
            message: "API key cannot target a different project."
          });
          return;
        }

        // Enforce environment restriction if configured on the key
        if (apiKey.allowedEnvironment) {
          const requestedEnv = req.body?.environment ? String(req.body.environment) : undefined;
          if (requestedEnv && requestedEnv !== apiKey.allowedEnvironment) {
            res.status(403).json({
              error: "Forbidden",
              message: `API key is restricted to environment '${apiKey.allowedEnvironment}'.`
            });
            return;
          }
        }

        await repo.touchApiKeyLastUsed(apiKey.id);
        req.project = project;
        req.apiKey = apiKey;
        return next();
      } catch (err: unknown) {
        console.error("[Auth] Error validating API key:", err);
        if (isDatabaseUnavailableError(err)) {
          res.status(503).json({ error: "ServiceUnavailable", message: "Database dependency is unavailable." });
          return;
        }
        res.status(500).json({ error: "InternalServerError", message: "Credential verification error." });
        return;
      }
    }

    // Only bypass when NO key was supplied and PAUSE_AUTH is explicitly enabled for local testing
    if (isAuthPaused()) {
      try {
        let user = await repo.findUserByEmail("developer@tracepilot.dev");
        if (!user) {
          user = await repo.createUser("developer@tracepilot.dev", "dev_pw_hash");
        }
        const projects = await repo.listProjectsByOwner(user.id, user.email);
        let project = projects[0];
        if (!project) {
          project = await repo.createProject("Dev Testing Project", user.id, "proj_dev_testing", user.email);
        }
        req.project = project;
        return next();
      } catch {
        req.project = DEV_PROJECT;
        return next();
      }
    }

    res.status(401).json({
      error: "Unauthorized",
      message: "Missing or invalid API key. Provide via 'Authorization: Bearer <API_KEY>' header."
    });
  };
}

export const requireApiKey = createRequireApiKey();

export async function requireUserAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers["authorization"] || "";
  let token = "";

  if (authHeader.startsWith("Bearer ")) {
    token = authHeader.slice(7).trim();
  }

  const repo = getRepository();

  if (token && token !== "dev_testing_token") {
    try {
      const decoded = verifyUserToken(token);
      if (decoded && decoded.userId) {
        const user = await repo.findUserById(decoded.userId);
        if (user) {
          req.user = user;
          return next();
        }
      }
      const neonUser = await authenticateNeonUser(token);
      if (neonUser) {
        req.user = neonUser;
        return next();
      }
    } catch (err: unknown) {
      console.error("[Auth] Error validating user token:", err);
      if (isDatabaseUnavailableError(err)) {
        res.status(503).json({ error: "ServiceUnavailable", message: "Database dependency is unavailable." });
        return;
      }
    }
  }

  if (isAuthPaused()) {
    try {
      let user = await repo.findUserByEmail("developer@tracepilot.dev");
      if (!user) {
        user = await repo.createUser("developer@tracepilot.dev", "dev_pw_hash");
      }
      req.user = user;
      return next();
    } catch {
      req.user = DEV_USER;
      return next();
    }
  }

  res.status(401).json({ error: "Unauthorized", message: "Missing or invalid JWT Bearer token." });
}
