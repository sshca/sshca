import { generateAuthenticationOptions } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { UserInputError } from "../../../errors";
import {
  assertManageRateLimit,
  requireFullLogin,
  savePasskeyChallenge,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";
import { parseTransports, webauthnConfig } from "../../../webauthn";

export const beginPasskeyReauthentication = async (
  _: any,
  _args: any,
  { user, req, res }: { user: AuthUser; req: Request; res: Response },
) => {
  const userId = requireFullLogin(user);
  assertManageRateLimit(req, userId);

  const userData = await prisma.user.findUnique({
    where: { id: userId },
    include: { passkeys: true },
  });
  if (!userData || userData.passkeys.length === 0) {
    throw new UserInputError("No passkeys registered");
  }

  const { rpID } = webauthnConfig();
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: userData.passkeys.map((passkey) => ({
      id: passkey.credentialId,
      transports: parseTransports(passkey.transports),
    })),
  });
  return savePasskeyChallenge(res, options, {
    type: "AUTHENTICATION",
    userId,
  });
};
