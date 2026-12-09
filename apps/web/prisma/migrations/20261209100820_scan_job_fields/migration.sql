-- AlterTable
ALTER TABLE "scan_jobs" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "cancel_requested" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "heartbeat_at" TIMESTAMP(3),
ADD COLUMN     "region" TEXT NOT NULL DEFAULT 'us-east-1',
ADD COLUMN     "requested_by_id" TEXT,
ADD COLUMN     "resources_seen" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "scan_mode" TEXT NOT NULL DEFAULT 'FULL';
