-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "public"."employee_gender" AS ENUM ('WOMAN', 'MAN');

-- CreateEnum
CREATE TYPE "public"."employee_role" AS ENUM ('OPERATIONAL', 'CASHIER');

-- CreateEnum
CREATE TYPE "public"."shift_preference" AS ENUM ('OPENING', 'CLOSING', 'VARIABLE');

-- CreateEnum
CREATE TYPE "public"."weekday" AS ENUM ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY');

-- CreateEnum
CREATE TYPE "public"."work_regime" AS ENUM ('SIX_BY_ONE', 'FIVE_BY_TWO');

-- CreateTable
CREATE TABLE "public"."employee_coverages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "coveringEmployeeId" UUID NOT NULL,
    "coveredEmployeeId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_coverages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."employees" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "gender" "public"."employee_gender",
    "role" "public"."employee_role" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "workRegime" "public"."work_regime" NOT NULL DEFAULT 'SIX_BY_ONE',
    "daysNotOff" "public"."weekday"[] DEFAULT ARRAY[]::"public"."weekday"[],
    "preferredDayOff" "public"."weekday",
    "fixedDayOff" "public"."weekday",
    "worksSunday" BOOLEAN NOT NULL DEFAULT true,
    "sundayAlternation" BOOLEAN NOT NULL DEFAULT false,
    "shiftPreference" "public"."shift_preference" NOT NULL DEFAULT 'VARIABLE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."store_staffing_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "day_of_week" VARCHAR(10) NOT NULL,
    "period" VARCHAR(10) NOT NULL,
    "minimum_cashiers" INTEGER NOT NULL DEFAULT 0,
    "minimum_operational" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_staffing_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_employee_coverages_covered" ON "public"."employee_coverages"("coveredEmployeeId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "unique_employee_coverage" ON "public"."employee_coverages"("coveringEmployeeId" ASC, "coveredEmployeeId" ASC);

-- CreateIndex
CREATE INDEX "idx_employees_active" ON "public"."employees"("active" ASC);

-- CreateIndex
CREATE INDEX "idx_employees_role" ON "public"."employees"("role" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "unique_day_period" ON "public"."store_staffing_settings"("day_of_week" ASC, "period" ASC);

-- AddForeignKey
ALTER TABLE "public"."employee_coverages" ADD CONSTRAINT "employee_coverages_coveredEmployeeId_fkey" FOREIGN KEY ("coveredEmployeeId") REFERENCES "public"."employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "public"."employee_coverages" ADD CONSTRAINT "employee_coverages_coveringEmployeeId_fkey" FOREIGN KEY ("coveringEmployeeId") REFERENCES "public"."employees"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
