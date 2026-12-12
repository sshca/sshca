import sshpk from "sshpk";
import {
  consumeClientCertGrant,
  releaseClientCertGrant,
} from "../../../clientLogin";
import { AuthenticationError } from "../../../errors";
import prisma from "../../../prisma";

export const generateKey = async (
  _: any,
  {
    key,
    subroleId,
  }: {
    key: string;
    subroleId: string;
  },
  { user }: { user: { id?: string; clientSessionId?: string } }
) => {
  const sessionId = await consumeClientCertGrant(user);
  try {
    return await issueClientCertificate(user.id!, key, subroleId);
  } catch (error) {
    await releaseClientCertGrant(sessionId, user.id!);
    throw error;
  }
};

const issueClientCertificate = async (
  userId: string,
  key: string,
  subroleId: string,
) => {
  const subrole = await prisma.subrole.findFirst({
    where: { role: { users: { some: { id: userId } } }, id: subroleId },
    select: {
      id: true,
      host: { select: { caKey: true } },
      extensions: true,
      force_command: true,
      source_address: true,
      username: true,
    },
  });
  if (!subrole) {
    throw new AuthenticationError(`User does not have subrole ${subroleId}`);
  }
  const privateKey = sshpk.parsePrivateKey(subrole.host.caKey, "ssh");
  const userKey = sshpk.parseKey(key, "ssh");
  const fingerprint = Uint8Array.from(userKey.fingerprint("sha256").hash);
  await prisma.userFingerprint.upsert({
    where: { fingerprint },
    update: {},
    create: {
      fingerprint,
      userId,
    },
  });
  const cert = sshpk.createCertificate(
    [sshpk.identityForUser(subrole.username)],
    userKey,
    sshpk.identityForUser("sshca"),
    privateKey,
    {
      validFrom: new Date(Date.now() - 5000),
      validUntil: new Date(
        Date.now() + 1000 * Number(process.env.CLIENT_VALIDITY_SECONDS)
      ),
    }
  );

  cert.signatures.openssh!.exts = [
    ...subrole.extensions.map((extension) => ({
      name: extension.replaceAll("_", "-"),
      critical: false,
      data: Buffer.from(""),
    })),
  ];
  if (subrole.force_command) {
    const extbuf = Buffer.alloc(4 + subrole.force_command.length);
    extbuf.writeInt32BE(subrole.force_command.length);
    extbuf.write(subrole.force_command, 4);
    cert.signatures.openssh!.exts.push({
      name: "force-command",
      critical: true,
      data: extbuf,
    });
  }
  if (subrole.source_address) {
    const extbuf = Buffer.alloc(4 + subrole.source_address.length);
    extbuf.writeInt32BE(subrole.source_address.length);
    extbuf.write(subrole.source_address, 4);
    cert.signatures.openssh!.exts.push({
      name: "source-address",
      critical: true,
      data: extbuf,
    });
  }
  cert.signatures.openssh!.keyId = `SSHCA certifcate\nUser:${userId}\nSubrole:${subrole.id}`;
  const signer = privateKey.createSign("sha512");
  // @ts-expect-error
  const blob = sshpk.Certificate.formats.openssh.toBuffer(cert, true);
  signer.write(blob);
  cert.signatures.openssh!.signature = signer.sign();
  return cert.toString("openssh");
};
