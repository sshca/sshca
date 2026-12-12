/// <reference types="cypress" />
/// <reference types="node" />

import { randomBytes } from "crypto";
import { hashSync } from "bcrypt";
import jwt from "jsonwebtoken";
import prisma from "../../../server/src/prisma";

const pluginConfig: Cypress.PluginConfig = (on, config) => {
  on("task", {
    "db:teardown": () => {
      return (async () => {
        await prisma.passkeyChallenge.deleteMany();
        await prisma.passkeyCredential.deleteMany();
        await prisma.subrole.deleteMany();
        await prisma.hostVerification.deleteMany();
        await prisma.host.deleteMany();
        await prisma.role.deleteMany();
        await prisma.user.deleteMany();
        await prisma.$disconnect();
        return null;
      })();
    },
    "db:seedPasskey": async ({ email, name }: { email: string; name: string }) => {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) throw new Error(`No user ${email}`);
      const passkey = await prisma.passkeyCredential.create({
        data: {
          credentialId: randomBytes(32).toString("base64url"),
          publicKey: randomBytes(77),
          counter: 0,
          transports: ["internal"],
          name,
          userId: user.id,
        },
      });
      return { id: passkey.id, userId: user.id, name: passkey.name };
    },
    "db:passkeysForEmail": async ({ email }: { email: string }) => {
      const user = await prisma.user.findUnique({
        where: { email },
        include: {
          passkeys: {
            select: { id: true, name: true, counter: true, userId: true },
            orderBy: { createdAt: "asc" },
          },
        },
      });
      return user?.passkeys ?? [];
    },
    "db:setPassword": async ({
      email,
      password,
      hash,
    }: {
      email: string;
      password: string;
      hash?: boolean;
    }) => {
      await prisma.user.update({
        where: { email },
        data: { password: hash ? hashSync(password, 10) : password },
      });
      return null;
    },
    "db:setPasskeyCounter": async ({
      email,
      counter,
    }: {
      email: string;
      counter: number;
    }) => {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) throw new Error(`No user ${email}`);
      await prisma.passkeyCredential.updateMany({
        where: { userId: user.id },
        data: { counter },
      });
      return null;
    },
    "db:seedChallenge": async ({
      email,
      challenge,
      sessionNonce,
      type,
      expired,
    }: {
      email: string;
      challenge: string;
      sessionNonce: string;
      type: "REGISTRATION" | "AUTHENTICATION";
      expired?: boolean;
    }) => {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) throw new Error(`No user ${email}`);
      await prisma.passkeyChallenge.create({
        data: {
          challenge,
          sessionNonce,
          type,
          userId: user.id,
          expiresAt: new Date(Date.now() + (expired ? -1000 : 5 * 60 * 1000)),
        },
      });
      return null;
    },
    "db:challengeCount": async ({ challenge }: { challenge: string }) => {
      return prisma.passkeyChallenge.count({ where: { challenge } });
    },
    "auth:staleToken": async ({ email }: { email: string }) => {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) throw new Error(`No user ${email}`);
      return jwt.sign(
        {
          id: user.id,
          fullLogin: true,
          iat: Math.floor(Date.now() / 1000) - 30 * 60,
        },
        process.env.JWT_PRIVATE,
        { algorithm: "RS256", expiresIn: "2d" },
      );
    },
  });
  return config;
};

export default pluginConfig;
