import type { Request } from "express";
import { UserInputError } from "./errors";

const hits = new Map<string, number[]>();

export const assertRateLimit = (
  key: string,
  limit: number,
  windowMs: number,
) => {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    throw new UserInputError("Too many requests");
  }
  recent.push(now);
  hits.set(key, recent);
};

export const clientIp = (req: Request) => {
  const address = req.ip || req.socket?.remoteAddress || "";
  return address || "unknown";
};

const windows = {
  login: { limit: 60, windowMs: 5 * 60 * 1000 },
  manage: { limit: 20, windowMs: 10 * 60 * 1000 },
  reauth: { limit: 5, windowMs: 15 * 60 * 1000 },
} as const;

export type PasskeyRateLimit = keyof typeof windows;

export const assertPasskeyRateLimit = (
  key: string,
  kind: PasskeyRateLimit,
) => {
  const policy = windows[kind];
  assertRateLimit(`passkey:${kind}:${key}`, policy.limit, policy.windowMs);
};
