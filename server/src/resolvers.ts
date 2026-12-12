import prisma from "./prisma";
import { Query } from "./resolvers/queries";
import { Mutation } from "./resolvers/mutations";
import { AuthUser } from "./verifyauth";

const canReadPasskeys = (viewer: AuthUser, ownerId?: string) =>
  Boolean(
    ownerId &&
      viewer.id &&
      viewer.fullLogin &&
      (viewer.id === ownerId || viewer.admin),
  );

export const resolvers = {
  Query,
  Mutation,
  User: {
    passkeys: async (
      parent: {
        id?: string;
        passkeys?: { createdAt: Date | number; lastUsedAt?: Date | number | null }[];
      },
      _args: unknown,
      { user }: { user: AuthUser },
    ) => {
      if (!canReadPasskeys(user, parent.id)) return [];
      if (Array.isArray(parent.passkeys)) return parent.passkeys;
      return prisma.passkeyCredential.findMany({
        where: { userId: parent.id },
        orderBy: { createdAt: "asc" },
      });
    },
  },
  PasskeyCredential: {
    createdAt: (passkey: { createdAt: Date | number }) =>
      passkey.createdAt instanceof Date
        ? passkey.createdAt.getTime()
        : passkey.createdAt,
    lastUsedAt: (passkey: { lastUsedAt?: Date | number | null }) =>
      passkey.lastUsedAt instanceof Date
        ? passkey.lastUsedAt.getTime()
        : passkey.lastUsedAt || null,
  },
};
