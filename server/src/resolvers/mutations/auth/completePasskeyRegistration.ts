import { RegistrationResponseJSON } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import { UserInputError } from "../../../errors";
import {
  assertAllowedOrigin,
  assertManageRateLimit,
  consumePasskeyChallenge,
  finishPasskeyResponse,
  parsePasskeyJson,
  readClientData,
  requireFullLogin,
  requireRecentAuth,
  verifyAndStoreRegistration,
} from "../../../passkeys";
import { cleanPasskeyName } from "../../../webauthn";
import { AuthUser } from "../../../verifyauth";

export const completePasskeyRegistration = async (
  _: any,
  { response, name }: { response: string; name?: string },
  { user, req, res }: { user: AuthUser; req: Request; res: Response },
) => {
  const userId = requireFullLogin(user);
  requireRecentAuth(user);
  assertManageRateLimit(req, userId);

  const parsed = parsePasskeyJson<RegistrationResponseJSON>(response);
  if (!parsed?.response?.clientDataJSON) {
    throw new UserInputError("Invalid passkey response");
  }
  const clientData = readClientData(parsed.response.clientDataJSON);
  assertAllowedOrigin(clientData.origin);
  const passkeyName = cleanPasskeyName(name);

  return finishPasskeyResponse(res, async () => {
    await consumePasskeyChallenge(req, {
      challenge: clientData.challenge,
      type: "REGISTRATION",
      userId,
    });
    return verifyAndStoreRegistration({
      response: parsed,
      expectedChallenge: clientData.challenge,
      userId,
      name: passkeyName,
    });
  });
};
