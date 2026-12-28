-- CreateEnum
CREATE TYPE "employee_date_off_rule_type" AS ENUM ('CANNOT_OFF', 'MUST_OFF');

-- DropForeignKey
ALTER TABLE "employee_coverages" DROP CONSTRAINT "employee_coverages_coveredEmployeeId_fkey";

-- DropForeignKey
ALTER TABLE "employee_coverages" DROP CONSTRAINT "employee_coverages_coveringEmployeeId_fkey";

-- AlterTable
ALTER TABLE "employee_coverages" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "employees" ADD COLUMN     "lunch_break_minutes" INTEGER NOT NULL DEFAULT 90,
ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3),
ALTER COLUMN "updatedAt" DROP DEFAULT,
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMP(3);

-- AlterTable
ALTER TABLE "store_staffing_settings" ALTER COLUMN "id" DROP DEFAULT,
ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "employee_day_off_conflicts" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "conflictingEmployeeId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_day_off_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_date_off_rules" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "type" "employee_date_off_rule_type" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_date_off_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_day_off_conflicts_conflictingEmployeeId_idx" ON "employee_day_off_conflicts"("conflictingEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "employee_day_off_conflicts_employeeId_conflictingEmployeeId_key" ON "employee_day_off_conflicts"("employeeId", "conflictingEmployeeId");

-- CreateIndex
CREATE INDEX "employee_date_off_rules_date_idx" ON "employee_date_off_rules"("date");

-- CreateIndex
CREATE UNIQUE INDEX "employee_date_off_rules_employeeId_date_key" ON "employee_date_off_rules"("employeeId", "date");

-- AddForeignKey
ALTER TABLE "employee_coverages" ADD CONSTRAINT "employee_coverages_coveringEmployeeId_fkey" FOREIGN KEY ("coveringEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_coverages" ADD CONSTRAINT "employee_coverages_coveredEmployeeId_fkey" FOREIGN KEY ("coveredEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_day_off_conflicts" ADD CONSTRAINT "employee_day_off_conflicts_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_day_off_conflicts" ADD CONSTRAINT "employee_day_off_conflicts_conflictingEmployeeId_fkey" FOREIGN KEY ("conflictingEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_date_off_rules" ADD CONSTRAINT "employee_date_off_rules_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "idx_employee_coverages_covered" RENAME TO "employee_coverages_coveredEmployeeId_idx";

-- RenameIndex
ALTER INDEX "unique_employee_coverage" RENAME TO "employee_coverages_coveringEmployeeId_coveredEmployeeId_key";

-- RenameIndex
ALTER INDEX "idx_employees_active" RENAME TO "employees_active_idx";

-- RenameIndex
ALTER INDEX "idx_employees_role" RENAME TO "employees_role_idx";

-- RenameIndex
ALTER INDEX "unique_day_period" RENAME TO "store_staffing_settings_day_of_week_period_key";
