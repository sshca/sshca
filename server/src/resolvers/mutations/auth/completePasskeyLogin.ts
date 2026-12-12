import { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { setFullLoginCookie } from "../../../auth";
import { AuthenticationError, UserInputError } from "../../../errors";
import {
  assertAllowedOrigin,
  assertLoginRateLimit,
  consumePasskeyChallenge,
  finishPasskeyResponse,
  parsePasskeyJson,
  readClientData,
  verifyAndTouchPasskey,
} from "../../../passkeys";
import prisma from "../../../prisma";

export const completePasskeyLogin = async (
  _: any,
  { response }: { response: string },
  { req, res }: { req: Request; res: Response },
) => {
  assertLoginRateLimit(req);
  const parsed = parsePasskeyJson<AuthenticationResponseJSON>(response);
  if (!parsed?.id || !parsed.response?.clientDataJSON) {
    throw new UserInputError("Invalid passkey response");
  }
  const clientData = readClientData(parsed.response.clientDataJSON);
  assertAllowedOrigin(clientData.origin);

  return finishPasskeyResponse(res, async () => {
    await consumePasskeyChallenge(req, {
      challenge: clientData.challenge,
      type: "AUTHENTICATION",
      userId: null,
    });
    const passkey = await prisma.passkeyCredential.findUnique({
      where: { credentialId: parsed.id },
      include: { user: { include: { roles: { select: { id: true } } } } },
    });
    if (!passkey) {
      throw new AuthenticationError("Invalid passkey");
    }
    await verifyAndTouchPasskey({
      response: parsed,
      expectedChallenge: clientData.challenge,
      passkey,
    });
    const admin = Boolean(
      passkey.user.roles.find((role) => role.id === "Admin"),
    );
    setFullLoginCookie(res, passkey.userId);
    return { id: passkey.userId, admin };
  });
};
