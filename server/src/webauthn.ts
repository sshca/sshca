import type { AuthenticatorTransport } from "@simplewebauthn/server";
import { UserInputError } from "./errors";

export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const REAUTH_WINDOW_MS = 10 * 60 * 1000;
export const PASSKEY_NAME_MAX = 80;

export const webauthnConfig = () => ({
  rpName: process.env.WEBAUTHN_RP_NAME,
  rpID: process.env.WEBAUTHN_RP_ID,
  origins: process.env.WEBAUTHN_ORIGIN.split(",").map((origin) =>
    origin.trim(),
  ),
});

export const challengeExpiresAt = () =>
  new Date(Date.now() + PASSKEY_CHALLENGE_TTL_MS);

export const userIdToHandle = (userId: string) =>
  Buffer.from(userId, "utf8").toString("base64url");

export const handleToUserId = (handle: string) =>
  Buffer.from(handle, "base64url").toString("utf8");

export const parseTransports = (
  transports: string[],
): AuthenticatorTransport[] =>
  transports.filter((transport): transport is AuthenticatorTransport =>
    ["ble", "hybrid", "internal", "nfc", "usb"].includes(transport),
  );

export const hasRecentAuth = (user: { authTime?: number }) =>
  typeof user.authTime === "number" &&
  Number.isFinite(user.authTime) &&
  Date.now() - user.authTime <= REAUTH_WINDOW_MS &&
  user.authTime - Date.now() < 60_000;

export const counterAdvanced = (stored: number, next: number) => {
  if (!Number.isInteger(stored) || !Number.isInteger(next)) return false;
  if (stored < 0 || next < 0) return false;
  if (stored === 0 && next === 0) return true;
  return next > stored;
};

export const cleanPasskeyName = (
  name: string | null | undefined,
  required = false,
) => {
  const trimmed = name?.trim() ?? "";
  if (!trimmed) {
    if (required) throw new UserInputError("Passkey name is required");
    return null;
  }
  if (trimmed.length > PASSKEY_NAME_MAX) {
    throw new UserInputError(
      `Passkey name must be ${PASSKEY_NAME_MAX} characters or fewer`,
    );
  }
  return trimmed;
};
