import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { PublicUser, UserRole } from "../src/types.ts";
import type { StoredUser } from "./types.ts";

export const SESSION_COOKIE_NAME = "messmate_session";
export const PERSISTENT_SESSION_MAX_AGE_SECONDS = 365 * 24 * 60 * 60; // 365 days (persists until explicit logout)

export function createDeviceSessionToken(): string {
  return `ds_${crypto.randomBytes(32).toString("hex")}`;
}

export function hashDeviceSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

let cachedJwtSecret: string | null = null;

export function getJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length > 0) {
    return process.env.JWT_SECRET.trim();
  }
  if (!cachedJwtSecret) {
    cachedJwtSecret = crypto.randomBytes(32).toString("hex");
  }
  return cachedJwtSecret;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, keyHex] = storedHash.split(":");
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export interface AuthTokenPayload {
  userId: string;
  role: UserRole;
  email: string;
  messId?: string;
}

export function signAuthToken(
  user: Pick<StoredUser, "id" | "role" | "email">,
  messId?: string,
): string {
  const payload: AuthTokenPayload = {
    userId: user.id,
    role: user.role,
    email: user.email,
    messId: messId ?? (user.role === "SUPER_ADMIN" ? "PLATFORM" : "main-mess"),
  };
  return jwt.sign(payload, getJwtSecret(), { expiresIn: "7d" });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret());
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      "userId" in decoded &&
      "role" in decoded
    ) {
      return decoded as AuthTokenPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function toPublicUser(
  user: StoredUser,
  messId?: string,
  messName?: string,
): PublicUser {
  const { passwordHash: _p, googleSub: _g, ...pub } = user;
  return {
    ...pub,
    messId: messId ?? pub.messId,
    messName: messName ?? pub.messName,
  };
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthTokenPayload;
  authViaCookie?: boolean;
  deviceSessionToken?: string;
  activeSessionToken?: string;
}

export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw || typeof raw !== "string") return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const xfProto = String(req.headers["x-forwarded-proto"] || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return xfProto === "https";
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
): void {
  const isHttps = isHttpsRequest(req);
  const expiresAt = new Date(
    Date.now() + PERSISTENT_SESSION_MAX_AGE_SECONDS * 1000,
  ).toUTCString();
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${PERSISTENT_SESSION_MAX_AGE_SECONDS}`,
    `Expires=${expiresAt}`,
  ];
  if (isHttps) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (isHttps) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.append("Set-Cookie", parts.join("; "));
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function extractSessionToken(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const bearer = extractBearerToken(req);
  if (bearer) return { token: bearer, viaCookie: false };
  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && cookieToken.trim().length > 0) {
    return { token: cookieToken.trim(), viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function csrfCookieGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    next();
    return;
  }
  if (
    req.path === "/payments/razorpay/webhook" ||
    req.originalUrl.startsWith("/api/payments/razorpay/webhook")
  ) {
    next();
    return;
  }
  if (extractBearerToken(req)) {
    next();
    return;
  }
  const cookies = parseCookies(req);
  if (!cookies[SESSION_COOKIE_NAME]) {
    next();
    return;
  }

  const xRequestedWith = String(req.headers["x-requested-with"] || "").trim();
  if (xRequestedWith === "MessMate-Client") {
    next();
    return;
  }

  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const origin = req.headers.origin || req.headers.referer;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // reject invalid origin
    }
  }

  res
    .status(403)
    .json({ error: "Cross-site request blocked by CSRF protection." });
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const { token, viaCookie } = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }
  if (token.startsWith("ds_")) {
    req.deviceSessionToken = token;
    req.activeSessionToken = token;
    req.authViaCookie = viaCookie;
    next();
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    if (viaCookie) {
      clearSessionCookie(req, res);
    }
    res
      .status(401)
      .json({ error: "Session expired or invalid. Please sign in again." });
    return;
  }
  req.auth = payload;
  req.activeSessionToken = token;
  req.authViaCookie = viaCookie;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res
        .status(403)
        .json({ error: "You do not have permission to perform this action." });
      return;
    }
    next();
  };
}
