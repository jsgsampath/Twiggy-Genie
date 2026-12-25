CREATE TABLE "ChatSubmission" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "textHash" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "events" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatSubmission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ChatSubmission_userId_requestId_key" ON "ChatSubmission"("userId", "requestId");
