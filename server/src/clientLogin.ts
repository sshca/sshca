import { randomBytes } from "crypto";
import type { Server, IncomingMessage } from "http";
import type { Duplex } from "stream";
import WebSocket from "ws";
import { signClientCertToken } from "./auth";
import { AuthenticationError } from "./errors";
import { authenticatePasskey } from "./passkeyAuth";
import prisma from "./prisma";
import { PASSKEY_CHALLENGE_TTL_MS } from "./webauthn";

// ws 7 exports the constructor, with Server attached to it.
const WebSocketServer = (
  WebSocket as unknown as {
    Server: new (options: { noServer: boolean }) => {
      handleUpgrade(
        request: IncomingMessage,
        socket: Duplex,
        head: Buffer,
        callback: (client: WebSocket) => void,
      ): void;
    };
  }
).Server;

const sockets = new Map<string, WebSocket>();

const clientCertWindowMs = () => PASSKEY_CHALLENGE_TTL_MS;

export const attachClientLogin = (server: Server) => {
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    if (request.url?.split("?")[0] !== "/api/client-login") {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      void openClientLogin(ws).catch(() => {
        ws.close();
      });
    });
  });
};

const openClientLogin = async (ws: WebSocket) => {
  await prisma.clientLoginSession.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
  const expiresAt = new Date(Date.now() + clientCertWindowMs());
  const session = await prisma.clientLoginSession.create({
    data: {
      expiresAt,
      nonce: randomBytes(32).toString("base64url"),
    },
  });
  sockets.set(session.id, ws);
  const close = () => {
    if (sockets.get(session.id) === ws) {
      sockets.delete(session.id);
    }
  };
  ws.on("close", close);
  ws.on("error", close);
  ws.send(
    JSON.stringify({
      type: "nonce",
      nonce: session.nonce,
      expiresAt: expiresAt.getTime(),
    }),
  );
  const timer = setTimeout(
    () => {
      ws.close();
    },
    clientCertWindowMs() * 2,
  );
  ws.on("close", () => clearTimeout(timer));
};

const socketIsOpen = (sessionId: string) =>
  sockets.get(sessionId)?.readyState === WebSocket.OPEN;

export const completeClientLogin = async (
  _: any,
  { nonce, response }: { nonce: string; response: string },
) => {
  const { userId } = await authenticatePasskey(response);
  const session = await prisma.clientLoginSession.findUnique({
    where: { nonce },
  });
  if (
    !session ||
    session.consumed ||
    session.userId ||
    session.expiresAt.getTime() < Date.now() ||
    !socketIsOpen(session.id)
  ) {
    throw new AuthenticationError("Invalid client login");
  }

  const expiresAt = new Date(Date.now() + clientCertWindowMs());
  const claimed = await prisma.clientLoginSession.updateMany({
    where: {
      id: session.id,
      userId: null,
      consumed: false,
      expiresAt: { gt: new Date() },
    },
    data: { userId, expiresAt },
  });
  if (claimed.count !== 1) {
    throw new AuthenticationError("Invalid client login");
  }

  const socket = sockets.get(session.id);
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    await prisma.clientLoginSession.update({
      where: { id: session.id },
      data: { userId: null },
    });
    throw new AuthenticationError("Client disconnected");
  }

  try {
    socket.send(
      JSON.stringify({
        type: "authorized",
        token: signClientCertToken(userId, session.id),
      }),
    );
  } catch {
    await prisma.clientLoginSession.update({
      where: { id: session.id },
      data: { userId: null },
    });
    throw new AuthenticationError("Client disconnected");
  }
  return true;
};

export const consumeClientCertGrant = async (user: {
  id?: string;
  clientSessionId?: string;
}) => {
  if (!user.id || !user.clientSessionId) {
    throw new AuthenticationError("Passkey confirmation required");
  }
  const claimed = await prisma.clientLoginSession.updateMany({
    where: {
      id: user.clientSessionId,
      userId: user.id,
      consumed: false,
      expiresAt: { gt: new Date() },
    },
    data: { consumed: true },
  });
  if (claimed.count !== 1) {
    throw new AuthenticationError("Passkey confirmation required");
  }
  return user.clientSessionId;
};

export const releaseClientCertGrant = async (
  sessionId: string,
  userId: string,
) => {
  await prisma.clientLoginSession.updateMany({
    where: { id: sessionId, userId, consumed: true },
    data: { consumed: false },
  });
};
