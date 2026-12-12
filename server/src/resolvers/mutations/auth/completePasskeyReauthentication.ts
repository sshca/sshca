import { AuthenticationResponseJSON } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { setFullLoginCookie } from "../../../auth";
import { AuthenticationError, UserInputError } from "../../../errors";
import {
  assertAllowedOrigin,
  assertManageRateLimit,
  consumePasskeyChallenge,
  finishPasskeyResponse,
  parsePasskeyJson,
  readClientData,
  requireFullLogin,
  verifyAndTouchPasskey,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";

export const completePasskeyReauthentication = async (
  _: any,
  { response }: { response: string },
  { user, req, res }: { user: AuthUser; req: Request; res: Response },
) => {
  const userId = requireFullLogin(user);
  assertManageRateLimit(req, userId);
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
      userId,
    });
    const passkey = await prisma.passkeyCredential.findUnique({
      where: { credentialId: parsed.id },
    });
    if (!passkey || passkey.userId !== userId) {
      throw new AuthenticationError("Invalid passkey");
    }
    await verifyAndTouchPasskey({
      response: parsed,
      expectedChallenge: clientData.challenge,
      passkey,
    });
    setFullLoginCookie(res, userId);
    return true;
  });
};
