CREATE TYPE "WebsiteRequestType" AS ENUM ('CONTACT', 'SIGNUP');
CREATE TYPE "WebsiteRequestStatus" AS ENUM ('NEW', 'REVIEWED');

CREATE TABLE "WebsiteRequest" (
    "id" TEXT NOT NULL,
    "type" "WebsiteRequestType" NOT NULL,
    "status" "WebsiteRequestStatus" NOT NULL DEFAULT 'NEW',
    "name" TEXT NOT NULL,
    "school" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT,
    "students" TEXT,
    "role" TEXT,
    "location" TEXT,
    "planId" TEXT,
    "planName" TEXT,
    "planTier" TEXT,
    "billingCycle" TEXT,
    "currency" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "WebsiteRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WebsiteRequest_createdAt_id_idx" ON "WebsiteRequest"("createdAt", "id");
