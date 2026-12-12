import { compareSync } from "bcrypt";
import type { Request, Response } from "express";
import { setFullLoginCookie } from "../../../auth";
import { AuthenticationError } from "../../../errors";
import {
  assertReauthRateLimit,
  requireFullLogin,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";

export const reauthenticate = async (
  _: any,
  { password }: { password: string },
  { user, req, res }: { user: AuthUser; req: Request; res: Response },
) => {
  const userId = requireFullLogin(user);
  assertReauthRateLimit(req, userId);

  const userData = await prisma.user.findUnique({
    where: { id: userId },
    select: { password: true },
  });
  let matches = false;
  try {
    matches = Boolean(userData?.password) && compareSync(password, userData!.password);
  } catch {
    matches = false;
  }
  if (!matches) {
    throw new AuthenticationError("Invalid password");
  }

  setFullLoginCookie(res, userId);
  return true;
};
