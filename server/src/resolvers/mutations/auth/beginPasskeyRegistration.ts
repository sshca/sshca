import { generateRegistrationOptions } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { AuthenticationError } from "../../../errors";
import {
  assertManageRateLimit,
  requireFullLogin,
  requireRecentAuth,
  savePasskeyChallenge,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";
import {
  parseTransports,
  userIdToHandle,
  webauthnConfig,
} from "../../../webauthn";

export const beginPasskeyRegistration = async (
  _: any,
  _args: any,
  { user, req, res }: { user: AuthUser; req: Request; res: Response },
) => {
  const userId = requireFullLogin(user);
  requireRecentAuth(user);
  assertManageRateLimit(req, userId);

  const userData = await prisma.user.findUnique({
    where: { id: userId },
    include: { passkeys: true },
  });
  if (!userData) {
    throw new AuthenticationError("Invalid Auth");
  }

  const { rpName, rpID } = webauthnConfig();
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: userData.email,
    userID: Buffer.from(userData.id, "utf8"),
    userDisplayName: userData.email,
    attestationType: "none",
    excludeCredentials: userData.passkeys.map((passkey) => ({
      id: passkey.credentialId,
      transports: parseTransports(passkey.transports),
    })),
    authenticatorSelection: {
      residentKey: "required",
      requireResidentKey: true,
      userVerification: "required",
    },
  });
  options.user.id = userIdToHandle(userData.id);

  return savePasskeyChallenge(res, options, {
    type: "REGISTRATION",
    userId: userData.id,
  });
};
