/*
  Warnings:

  - A unique constraint covering the columns `[finding_id]` on the table `remediation_tasks` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "findings" ADD COLUMN     "accepted_until" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "simulator_fixes" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "cloud_account_id" TEXT NOT NULL,
    "rule_key" TEXT NOT NULL,
    "resource_key" TEXT NOT NULL,
    "applied_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "simulator_fixes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "simulator_fixes_cloud_account_id_rule_key_resource_key_key" ON "simulator_fixes"("cloud_account_id", "rule_key", "resource_key");

-- CreateIndex
CREATE UNIQUE INDEX "remediation_tasks_finding_id_key" ON "remediation_tasks"("finding_id");

-- AddForeignKey
ALTER TABLE "simulator_fixes" ADD CONSTRAINT "simulator_fixes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "simulator_fixes" ADD CONSTRAINT "simulator_fixes_cloud_account_id_fkey" FOREIGN KEY ("cloud_account_id") REFERENCES "cloud_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
