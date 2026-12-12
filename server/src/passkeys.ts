import { randomBytes } from "crypto";
import type { Request, Response } from "express";
import {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { decodeClientDataJSON } from "@simplewebauthn/server/helpers";
import {
  clearPasskeySessionCookie,
  PASSKEY_SESSION_COOKIE,
  setPasskeySessionCookie,
} from "./cookies";
import { AuthenticationError, UserInputError } from "./errors";
import prisma from "./prisma";
import {
  assertPasskeyRateLimit,
  assertRateLimit,
  clientIp,
} from "./rateLimit";
import { AuthUser, verifyAuth } from "./verifyauth";
import {
  challengeExpiresAt,
  cleanPasskeyName,
  counterAdvanced,
  handleToUserId,
  hasRecentAuth,
  parseTransports,
  PASSKEY_CHALLENGE_TTL_MS,
  webauthnConfig,
} from "./webauthn";

type ChallengeType = "REGISTRATION" | "AUTHENTICATION";

export const requireFullLogin = (user: AuthUser) => {
  if (!verifyAuth(user, false, true) || !user.id) {
    throw new AuthenticationError("Invalid Auth");
  }
  return user.id;
};

export const requireRecentAuth = (user: AuthUser) => {
  if (!hasRecentAuth(user)) {
    throw new AuthenticationError("Reauthentication required");
  }
};

export const assertManageRateLimit = (req: Request, userId: string) => {
  assertPasskeyRateLimit(userId, "manage");
  assertRateLimit(
    `passkey:manage-ip:${clientIp(req)}`,
    30,
    10 * 60 * 1000,
  );
};

export const assertLoginRateLimit = (req: Request) => {
  assertPasskeyRateLimit(clientIp(req), "login");
};

export const assertReauthRateLimit = (req: Request, userId: string) => {
  assertPasskeyRateLimit(userId, "reauth");
  assertRateLimit(`passkey:reauth-ip:${clientIp(req)}`, 30, 15 * 60 * 1000);
};

const isUniqueConstraint = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  (error as { code: string }).code === "P2002";

export const parsePasskeyJson = <T>(response: string): T => {
  try {
    return JSON.parse(response) as T;
  } catch {
    throw new UserInputError("Invalid passkey response");
  }
};

export const readClientData = (clientDataJSON: string) => {
  try {
    return decodeClientDataJSON(clientDataJSON);
  } catch {
    throw new UserInputError("Invalid passkey response");
  }
};

export const assertAllowedOrigin = (origin: string) => {
  const config = webauthnConfig();
  if (!config.origins.includes(origin)) {
    throw new AuthenticationError("Invalid passkey");
  }
  return config;
};

const readSessionNonce = (req: Request) => {
  const nonce = req.cookies?.[PASSKEY_SESSION_COOKIE];
  if (typeof nonce !== "string" || nonce.length < 32) {
    throw new AuthenticationError("Invalid passkey challenge");
  }
  return nonce;
};

export const savePasskeyChallenge = async (
  res: Response,
  options: { challenge: string },
  meta: { type: ChallengeType; userId: string | null },
) => {
  await prisma.passkeyChallenge.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  if (meta.userId) {
    await prisma.passkeyChallenge.deleteMany({
      where: { userId: meta.userId, type: meta.type },
    });
  }
  const sessionNonce = randomBytes(32).toString("base64url");
  setPasskeySessionCookie(res, sessionNonce, PASSKEY_CHALLENGE_TTL_MS);
  await prisma.passkeyChallenge.create({
    data: {
      challenge: options.challenge,
      expiresAt: challengeExpiresAt(),
      type: meta.type,
      userId: meta.userId,
      sessionNonce,
    },
  });
  return JSON.stringify(options);
};

export const consumePasskeyChallenge = async (
  req: Request,
  args: { challenge: string; type: ChallengeType; userId: string | null },
) => {
  const sessionNonce = readSessionNonce(req);
  const deleted = await prisma.passkeyChallenge.deleteMany({
    where: {
      challenge: args.challenge,
      type: args.type,
      userId: args.userId,
      sessionNonce,
      expiresAt: { gt: new Date() },
    },
  });
  if (deleted.count !== 1) {
    throw new AuthenticationError("Invalid passkey challenge");
  }
};

const wrapPasskeyError = (error: unknown): never => {
  if (error instanceof AuthenticationError || error instanceof UserInputError) {
    throw error;
  }
  throw new AuthenticationError("Invalid passkey");
};

export const verifyAndTouchPasskey = async (args: {
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
  passkey: {
    id: string;
    credentialId: string;
    publicKey: Uint8Array;
    counter: number;
    transports: string[];
    userId: string;
  };
}) => {
  const userHandle = args.response.response.userHandle;
  if (userHandle && handleToUserId(userHandle) !== args.passkey.userId) {
    throw new AuthenticationError("Invalid passkey");
  }
  const { origins, rpID } = webauthnConfig();
  const verification = await verifyAuthenticationResponse({
    response: args.response,
    expectedChallenge: args.expectedChallenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
    expectedType: "webauthn.get",
    requireUserVerification: true,
    credential: {
      id: args.passkey.credentialId,
      publicKey: new Uint8Array(args.passkey.publicKey),
      counter: args.passkey.counter,
      transports: parseTransports(args.passkey.transports),
    },
  }).catch(wrapPasskeyError);
  const info = verification.authenticationInfo;
  if (
    !verification.verified ||
    !info.userVerified ||
    !origins.includes(info.origin) ||
    info.rpID !== rpID ||
    !counterAdvanced(args.passkey.counter, info.newCounter)
  ) {
    throw new AuthenticationError("Invalid passkey");
  }
  const updated = await prisma.passkeyCredential.updateMany({
    where: { id: args.passkey.id, counter: args.passkey.counter },
    data: {
      counter: info.newCounter,
      credentialDeviceType: info.credentialDeviceType,
      credentialBackedUp: info.credentialBackedUp,
      lastUsedAt: new Date(),
    },
  });
  if (updated.count !== 1) {
    throw new AuthenticationError("Invalid passkey");
  }
};

export const verifyAndStoreRegistration = async (args: {
  response: RegistrationResponseJSON;
  expectedChallenge: string;
  userId: string;
  name: string | null;
}) => {
  const { origins, rpID } = webauthnConfig();
  const verification = await verifyRegistrationResponse({
    response: args.response,
    expectedChallenge: args.expectedChallenge,
    expectedOrigin: origins,
    expectedRPID: rpID,
    expectedType: "webauthn.create",
    requireUserVerification: true,
  }).catch(wrapPasskeyError);
  if (!verification.verified || !verification.registrationInfo.userVerified) {
    throw new AuthenticationError("Invalid passkey response");
  }
  const info = verification.registrationInfo;
  if (!origins.includes(info.origin) || (info.rpID && info.rpID !== rpID)) {
    throw new AuthenticationError("Invalid passkey response");
  }
  try {
    return await prisma.passkeyCredential.create({
      data: {
        credentialId: info.credential.id,
        publicKey: Buffer.from(info.credential.publicKey),
        counter: info.credential.counter,
        transports: parseTransports(args.response.response.transports || []),
        name: args.name,
        credentialDeviceType: info.credentialDeviceType,
        credentialBackedUp: info.credentialBackedUp,
        userId: args.userId,
      },
    });
  } catch (error) {
    if (isUniqueConstraint(error)) {
      throw new UserInputError("Passkey is already registered");
    }
    throw error;
  }
};

export const deletePasskeyKeepingSignIn = async (args: {
  passkeyId: string;
  ownerId: string;
}) => {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${args.ownerId} FOR UPDATE`;
    const owner = await tx.user.findUnique({
      where: { id: args.ownerId },
      select: { password: true, passkeys: { select: { id: true } } },
    });
    if (!owner || !owner.passkeys.some((passkey) => passkey.id === args.passkeyId)) {
      throw new AuthenticationError("Invalid Auth");
    }
    const hasPassword = owner.password.length > 0;
    const remainingPasskeys = owner.passkeys.length - 1;
    if ((hasPassword ? 1 : 0) + remainingPasskeys < 1) {
      throw new UserInputError("Cannot remove the last sign-in method");
    }
    await tx.passkeyCredential.delete({ where: { id: args.passkeyId } });
  });
};

export const finishPasskeyResponse = async <T>(
  res: Response,
  work: () => Promise<T>,
): Promise<T> => {
  try {
    return await work();
  } finally {
    clearPasskeySessionCookie(res);
  }
};
