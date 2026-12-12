import { Response } from "express";
import { setFullLoginCookie } from "../../../auth";
import { authenticatePasskey } from "../../../passkeyAuth";

export const completePasskeyLogin = async (
  _: any,
  { response }: { response: string },
  { res }: { res: Response },
) => {
  const { userId, admin } = await authenticatePasskey(response);
  setFullLoginCookie(res, userId);
  return { id: userId, admin };
};
