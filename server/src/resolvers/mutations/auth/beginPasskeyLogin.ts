import { generateAuthenticationOptions } from "@simplewebauthn/server";
import type { Request, Response } from "express";
import {
  assertLoginRateLimit,
  savePasskeyChallenge,
} from "../../../passkeys";
import { webauthnConfig } from "../../../webauthn";

export const beginPasskeyLogin = async (
  _: any,
  _args: any,
  { req, res }: { req: Request; res: Response },
) => {
  assertLoginRateLimit(req);
  const { rpID } = webauthnConfig();
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
  });
  return savePasskeyChallenge(res, options, {
    type: "AUTHENTICATION",
    userId: null,
  });
};
