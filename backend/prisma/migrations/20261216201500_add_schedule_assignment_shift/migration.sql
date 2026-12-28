/*
  Warnings:

  - You are about to drop the column `updated_at` on the `store_calendar_settings` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "schedule_assignments" ADD COLUMN     "shift" VARCHAR(10);

-- AlterTable
ALTER TABLE "store_calendar_settings" DROP COLUMN "updated_at",
ADD COLUMN     "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;
