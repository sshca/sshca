import { CookieOptions, Response } from "express";

export const PASSKEY_SESSION_COOKIE = "passkey_session";

export const authCookieOptions = (): CookieOptions => ({
  domain: process.env.DOMAIN,
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV?.toLowerCase() === "production",
});

const passkeySessionCookieOptions = (maxAge?: number): CookieOptions => ({
  ...authCookieOptions(),
  path: "/",
  ...(maxAge === undefined ? {} : { maxAge }),
});

export const setPasskeySessionCookie = (
  res: Response,
  nonce: string,
  maxAge: number,
) => {
  res.cookie(
    PASSKEY_SESSION_COOKIE,
    nonce,
    passkeySessionCookieOptions(maxAge),
  );
};

export const clearPasskeySessionCookie = (res: Response) => {
  res.clearCookie(PASSKEY_SESSION_COOKIE, passkeySessionCookieOptions());
};
