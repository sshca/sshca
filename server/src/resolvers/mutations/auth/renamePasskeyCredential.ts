import type { Request } from "express";
import { AuthenticationError } from "../../../errors";
import {
  assertManageRateLimit,
  requireFullLogin,
} from "../../../passkeys";
import prisma from "../../../prisma";
import { AuthUser } from "../../../verifyauth";
import { cleanPasskeyName } from "../../../webauthn";

export const renamePasskeyCredential = async (
  _: any,
  { id, name }: { id: string; name: string },
  { user, req }: { user: AuthUser; req: Request },
) => {
  const userId = requireFullLogin(user);
  assertManageRateLimit(req, userId);
  const passkeyName = cleanPasskeyName(name, true);

  const passkey = await prisma.passkeyCredential.findUnique({
    where: { id },
    select: { id: true, userId: true },
  });
  if (!passkey || passkey.userId !== userId) {
    throw new AuthenticationError("Invalid Auth");
  }

  return prisma.passkeyCredential.update({
    where: { id: passkey.id },
    data: { name: passkeyName },
  });
};
