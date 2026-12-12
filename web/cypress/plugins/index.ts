/// <reference types="cypress" />
/// <reference types="node" />

import { randomBytes } from "crypto";
import { hashSync } from "bcrypt";
import jwt from "jsonwebtoken";
import prisma from "../../../server/src/prisma";

type PendingClientLogin = {
  socket: WebSocket;
  token?: string;
  waiters: Array<(token: string) => void>;
};

const pendingClientLogins = new Map<string, PendingClientLogin>();

const socketText = (data: unknown) => {
  if (typeof data === "string") {
    return data;
  }
  if (data instanceof Buffer) {
    return data.toString("utf8");
  }
  return String(data);
};

const pluginConfig: Cypress.PluginConfig = (on, config) => {
  on("task", {
    "db:teardown": () => {
      return (async () => {
        await prisma.clientLoginSession.deleteMany();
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
    "client:beginLogin": () =>
      new Promise((resolve, reject) => {
        const ws = new WebSocket("ws://127.0.0.1:4000/api/client-login");
        const timer = setTimeout(() => {
          ws.close();
          reject(new Error("client login nonce timed out"));
        }, 5000);
        ws.addEventListener("error", () => {
          clearTimeout(timer);
          reject(new Error("client login socket failed"));
        });
        ws.addEventListener("message", (event) => {
          const message = JSON.parse(socketText(event.data)) as {
            type?: string;
            nonce?: string;
            token?: string;
          };
          if (message.type === "nonce" && message.nonce) {
            clearTimeout(timer);
            pendingClientLogins.set(message.nonce, { socket: ws, waiters: [] });
            resolve(message.nonce);
          }
          if (message.type === "authorized" && message.token) {
            const token = message.token;
            const match = [...pendingClientLogins.entries()].find(
              ([, value]) => value.socket === ws,
            );
            if (!match) {
              return;
            }
            const [nonce, entry] = match;
            entry.token = token;
            const waiters = entry.waiters.splice(0);
            if (waiters.length > 0) {
              pendingClientLogins.delete(nonce);
              waiters.forEach((wait) => wait(token));
            }
            ws.close();
          }
        });
      }),
    "client:waitForToken": ({ nonce }: { nonce: string }) =>
      new Promise((resolve, reject) => {
        const pending = pendingClientLogins.get(nonce);
        if (!pending) {
          reject(new Error("no client login socket"));
          return;
        }
        if (pending.token) {
          pendingClientLogins.delete(nonce);
          resolve(pending.token);
          return;
        }
        const timer = setTimeout(() => {
          reject(new Error("client login confirmation timed out"));
        }, 20000);
        pending.waiters.push((token) => {
          clearTimeout(timer);
          resolve(token);
        });
      }),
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
