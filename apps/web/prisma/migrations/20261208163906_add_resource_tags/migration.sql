-- AlterTable
ALTER TABLE "cloud_resources" ADD COLUMN     "tags_json" JSONB NOT NULL DEFAULT '{}';
