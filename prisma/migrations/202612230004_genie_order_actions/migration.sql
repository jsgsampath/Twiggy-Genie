ALTER TABLE "OrderConfirmation" ADD COLUMN "conversationId" TEXT;
CREATE TABLE "GenieAction" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GenieAction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GenieAction_userId_requestId_key" ON "GenieAction"("userId","requestId");
