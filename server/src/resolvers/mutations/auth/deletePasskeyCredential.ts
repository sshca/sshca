import type { Request } from "express";
import { AuthenticationError } from "../../../errors";
import {
  assertManageRateLimit,
  deletePasskeyKeepingSignIn,
  requireFullLogin,
  requireRecentAuth,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";

export const deletePasskeyCredential = async (
  _: any,
  { id }: { id: string },
  { user, req }: { user: AuthUser; req: Request },
) => {
  const userId = requireFullLogin(user);
  requireRecentAuth(user);
  assertManageRateLimit(req, userId);

  const passkey = await prisma.passkeyCredential.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!passkey || (passkey.userId !== userId && !user.admin)) {
    throw new AuthenticationError("Invalid Auth");
  }

  await deletePasskeyKeepingSignIn({
    passkeyId: passkey.id,
    ownerId: passkey.userId,
  });
  return { id: passkey.id };
};
