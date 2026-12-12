import { AuthenticationError, UserInputError } from "../errors";
import sshpk from "sshpk";
import { hasRecentAuth } from "../webauthn";
import prisma from "../prisma";
import { AuthUser, verifyAuth } from "../verifyauth";

const formatPasskeys = <
  T extends {
    passkeys?: { createdAt: Date; lastUsedAt: Date | null }[];
  },
>(
  user: T,
) => ({
  ...user,
  passkeys:
    user.passkeys?.map((passkey) => ({
      ...passkey,
      createdAt: passkey.createdAt.getTime(),
      lastUsedAt: passkey.lastUsedAt?.getTime() || null,
    })) || [],
});

export const Query = {
  allRoles: (_parent: any, _args: any, { user }: { user: { id?: string } }) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    return prisma.role.findMany();
  },
  allHosts: async (
    _parent: any,
    _args: any,
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    return (await prisma.host.findMany()).map((host) => ({
      ...host,
      fingerprint: host.fingerprint
        ? Buffer.from(host.fingerprint).toString("base64")
        : undefined,
    }));
  },
  allUsers: async (
    _parent: any,
    _args: any,
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    return (
      await prisma.user.findMany({
        include: {
          fingerprint: { select: { fingerprint: true } },
          passkeys: { orderBy: { createdAt: "asc" } },
        },
      })
    ).map((user) => ({
      ...formatPasskeys(user),
      fingerprint: user.fingerprint.map((f) => ({
        fingerprint: Buffer.from(f.fingerprint).toString("base64"),
      })),
    }));
  },
  user: async (
    _: any,
    { id: userId }: { id: string },
    { user }: { user: AuthUser },
  ) => {
    const self =
      Boolean(user.id) &&
      user.id === userId &&
      verifyAuth(user, false, true);
    if (!verifyAuth(user) && !self) {
      throw new UserInputError("Invalid Auth");
    }
    const fetchedUser = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        roles: true,
        fingerprint: { select: { fingerprint: true } },
        passkeys: { orderBy: { createdAt: "asc" } },
      },
    });
    return {
      ...formatPasskeys(fetchedUser!),
      fingerprint: fetchedUser!.fingerprint.map((f) => ({
        ...f,
        fingerprint: Buffer.from(f.fingerprint).toString("base64"),
      })),
    };
  },
  role: (
    _: any,
    { id: roleId }: { id: string },
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    return prisma.role.findUnique({
      where: { id: roleId },
      include: {
        subroles: {
          select: {
            extensions: true,
            host: true,
            username: true,
            id: true,
            hostId: true,
          },
        },
        users: true,
      },
    });
  },
  host: async (
    _: any,
    { id: hostId }: { id: string },
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    const host = await prisma.host.findUnique({
      where: { id: hostId },
      include: { subroles: { include: { role: true } } },
    });
    return host
      ? {
          ...host,
          fingerprint: host.fingerprint
            ? Buffer.from(host.fingerprint).toString("base64")
            : undefined,
          caPub: sshpk.parsePrivateKey(host.caKey).toPublic().toString("ssh"),
        }
      : null;
  },
  isFirstUser: async () => (await prisma.user.count()) === 0,
  key: async () =>
    sshpk
      .parsePrivateKey(process.env.SSH_KEY, "ssh")
      .toPublic()
      .toString("ssh"),
  me: async (
    _parent: any,
    _args: any,
    { user }: { user: AuthUser },
  ) => {
    if (!verifyAuth(user, false, true) || !user.id) {
      return null;
    }
    const fetchedUser = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        roles: true,
        fingerprint: { select: { fingerprint: true } },
        passkeys: { orderBy: { createdAt: "asc" } },
      },
    });
    return fetchedUser
      ? {
          ...formatPasskeys(fetchedUser),
          fingerprint: fetchedUser.fingerprint.map((f) => ({
            ...f,
            fingerprint: Buffer.from(f.fingerprint).toString("base64"),
          })),
        }
      : null;
  },
  reauthenticationRequired: (
    _parent: any,
    _args: any,
    { user }: { user: AuthUser },
  ) => {
    if (!verifyAuth(user, false, true) || !user.id) {
      throw new AuthenticationError("Invalid Auth");
    }
    return !hasRecentAuth(user);
  },
  hostVerificationStatus: async (_: any, { id: requestId }: { id: string }) => {
    const status = await prisma.hostVerification.findUnique({
      where: { id: requestId },
    });
    return {
      ...status,
      fingerprint: status
        ? Buffer.from(status.fingerprint).toString("base64")
        : undefined,
    };
  },
  listSubroles: async (
    _parent: any,
    _args: any,
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user, false, false)) {
      throw new UserInputError("Invalid Auth");
    }
    const userData = await prisma.user.findUnique({
      where: { id: user.id },
      include: {
        roles: {
          include: {
            subroles: {
              select: {
                id: true,
                username: true,
                hostId: true,
                host: { select: { name: true, hostname: true, id: true } },
              },
            },
          },
        },
      },
    });
    return userData!.roles.map((role) => role.subroles).flat();
  },
  hostVerificationStatuses: async (
    _parent: any,
    _args: any,
    { user }: { user: { id?: string } },
  ) => {
    if (!verifyAuth(user)) {
      throw new UserInputError("Invalid Auth");
    }
    return (await prisma.hostVerification.findMany()).map((verification) => ({
      ...verification,
      fingerprint: verification.fingerprint
        ? Buffer.from(verification.fingerprint).toString("base64")
        : undefined,
    }));
  },
};
