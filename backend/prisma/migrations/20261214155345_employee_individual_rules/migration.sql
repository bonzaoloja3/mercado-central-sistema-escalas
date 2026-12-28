-- DropForeignKey
ALTER TABLE "employee_coverages" DROP CONSTRAINT "employee_coverages_coveredEmployeeId_fkey";

-- DropForeignKey
ALTER TABLE "employee_coverages" DROP CONSTRAINT "employee_coverages_coveringEmployeeId_fkey";

-- AlterTable
ALTER TABLE "employee_coverages" ALTER COLUMN "id" SET DEFAULT gen_random_uuid(),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "employee_date_off_rules" ALTER COLUMN "id" SET DEFAULT gen_random_uuid(),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "employee_day_off_conflicts" ALTER COLUMN "id" SET DEFAULT gen_random_uuid(),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "employees" ALTER COLUMN "id" SET DEFAULT gen_random_uuid(),
ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMPTZ(6),
ALTER COLUMN "updatedAt" SET DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "updatedAt" SET DATA TYPE TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "store_staffing_settings" ALTER COLUMN "id" SET DEFAULT gen_random_uuid(),
ALTER COLUMN "updated_at" SET DEFAULT CURRENT_TIMESTAMP;

-- AddForeignKey
ALTER TABLE "employee_coverages" ADD CONSTRAINT "employee_coverages_coveringEmployeeId_fkey" FOREIGN KEY ("coveringEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "employee_coverages" ADD CONSTRAINT "employee_coverages_coveredEmployeeId_fkey" FOREIGN KEY ("coveredEmployeeId") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- RenameIndex
ALTER INDEX "employee_coverages_coveredEmployeeId_idx" RENAME TO "idx_employee_coverages_covered";

-- RenameIndex
ALTER INDEX "employee_coverages_coveringEmployeeId_coveredEmployeeId_key" RENAME TO "unique_employee_coverage";

-- RenameIndex
ALTER INDEX "employees_active_idx" RENAME TO "idx_employees_active";

-- RenameIndex
ALTER INDEX "employees_role_idx" RENAME TO "idx_employees_role";

-- RenameIndex
ALTER INDEX "store_staffing_settings_day_of_week_period_key" RENAME TO "unique_day_period";
