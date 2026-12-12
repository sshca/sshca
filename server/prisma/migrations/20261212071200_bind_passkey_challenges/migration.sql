DELETE FROM "PasskeyChallenge";

ALTER TABLE "PasskeyChallenge" ADD COLUMN "sessionNonce" TEXT NOT NULL;
