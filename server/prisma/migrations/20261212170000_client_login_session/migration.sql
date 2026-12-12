CREATE TABLE "ClientLoginSession" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "nonce" TEXT NOT NULL,
    "consumed" BOOLEAN NOT NULL DEFAULT false,
    "userId" TEXT,

    CONSTRAINT "ClientLoginSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ClientLoginSession_nonce_key" ON "ClientLoginSession"("nonce");
CREATE INDEX "ClientLoginSession_expiresAt_idx" ON "ClientLoginSession"("expiresAt");

ALTER TABLE "ClientLoginSession" ADD CONSTRAINT "ClientLoginSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
