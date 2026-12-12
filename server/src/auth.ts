import { Response } from "express";
import jwt from "jsonwebtoken";
import { authCookieOptions } from "./cookies";

export const setFullLoginCookie = (res: Response, userId: string) => {
  res.cookie(
    "token",
    jwt.sign({ id: userId, fullLogin: true }, process.env.JWT_PRIVATE, {
      expiresIn: "2 days",
      algorithm: "RS256",
    }),
    authCookieOptions(),
  );
};

export const signClientCertToken = (userId: string, clientSessionId: string) =>
  jwt.sign(
    { id: userId, fullLogin: false, clientSessionId },
    process.env.JWT_PRIVATE,
    {
      expiresIn: "5 minutes",
      algorithm: "RS256",
      noTimestamp: true,
    },
  );
