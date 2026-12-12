import assert from "node:assert/strict";
import crypto from "node:crypto";
import { test } from "node:test";
import {
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";

const RP_ID = "sshca.lavallee.one";
const ORIGIN = "https://sshca.lavallee.one";
const CHALLENGE = "dGVzdC1jaGFsbGVuZ2U";

const b64url = (bytes: Buffer) => bytes.toString("base64url");

const cborHead = (major: number, length: number) => {
  if (length < 24) return Buffer.from([(major << 5) | length]);
  if (length < 256) return Buffer.from([(major << 5) | 24, length]);
  const out = Buffer.alloc(3);
  out[0] = (major << 5) | 25;
  out.writeUInt16BE(length, 1);
  return out;
};

const cborText = (value: string) => {
  const bytes = Buffer.from(value);
  return Buffer.concat([cborHead(3, bytes.length), bytes]);
};

const cborBytes = (bytes: Buffer) =>
  Buffer.concat([cborHead(2, bytes.length), bytes]);

const attestationObject = (authData: Buffer) =>
  Buffer.concat([
    Buffer.from([0xa3]),
    cborText("fmt"),
    cborText("none"),
    cborText("attStmt"),
    Buffer.from([0xa0]),
    cborText("authData"),
    cborBytes(authData),
  ]);

test("verifies an ES256 passkey assertion", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const jwk = publicKey.export({ format: "jwk" });
  const x = Buffer.from(jwk.x!, "base64url");
  const y = Buffer.from(jwk.y!, "base64url");
  const cose = Buffer.concat([
    Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]),
    x,
    Buffer.from([0x22, 0x58, 0x20]),
    y,
  ]);
  const credentialId = crypto.randomBytes(16);
  const rpIdHash = crypto.createHash("sha256").update(RP_ID).digest();
  const credentialLength = Buffer.alloc(2);
  credentialLength.writeUInt16BE(credentialId.length);
  // UP, UV, backup eligibility, backup state, and attested credential data.
  const registrationData = Buffer.concat([
    rpIdHash,
    Buffer.from([0x5d]),
    Buffer.alloc(4),
    Buffer.alloc(16),
    credentialLength,
    credentialId,
    cose,
  ]);
  const registrationClientData = Buffer.from(
    JSON.stringify({
      type: "webauthn.create",
      challenge: CHALLENGE,
      origin: ORIGIN,
      crossOrigin: false,
    }),
  );
  const registration = await verifyRegistrationResponse({
    response: {
      id: b64url(credentialId),
      rawId: b64url(credentialId),
      type: "public-key",
      response: {
        attestationObject: b64url(attestationObject(registrationData)),
        clientDataJSON: b64url(registrationClientData),
        transports: ["internal", "hybrid"],
      },
      clientExtensionResults: {},
    },
    expectedChallenge: CHALLENGE,
    expectedOrigin: ORIGIN,
    expectedRPID: RP_ID,
    requireUserVerification: true,
  });
  assert.equal(registration.verified, true);

  const authenticationData = Buffer.concat([
    rpIdHash,
    Buffer.from([0x1d]),
    Buffer.alloc(4),
  ]);
  const authenticationClientData = Buffer.from(
    JSON.stringify({
      type: "webauthn.get",
      challenge: CHALLENGE,
      origin: ORIGIN,
      crossOrigin: false,
    }),
  );
  const signature = crypto.sign(
    "sha256",
    Buffer.concat([
      authenticationData,
      crypto.createHash("sha256").update(authenticationClientData).digest(),
    ]),
    privateKey,
  );
  const authentication = await verifyAuthenticationResponse({
    response: {
      id: b64url(credentialId),
      rawId: b64url(credentialId),
      type: "public-key",
      response: {
        authenticatorData: b64url(authenticationData),
        clientDataJSON: b64url(authenticationClientData),
        signature: b64url(signature),
        userHandle: b64url(Buffer.from("user-id")),
      },
      clientExtensionResults: {},
      authenticatorAttachment: "platform",
    },
    expectedChallenge: CHALLENGE,
    expectedOrigin: ORIGIN,
    expectedRPID: RP_ID,
    requireUserVerification: true,
    credential: {
      id: registration.registrationInfo.credential.id,
      publicKey: registration.registrationInfo.credential.publicKey,
      counter: 0,
      transports: ["hybrid", "internal"],
    },
  });

  assert.equal(authentication.verified, true);
  assert.equal(authentication.authenticationInfo.newCounter, 0);
  assert.equal(authentication.authenticationInfo.credentialBackedUp, true);
  assert.equal(
    authentication.authenticationInfo.credentialDeviceType,
    "multiDevice",
  );
});
