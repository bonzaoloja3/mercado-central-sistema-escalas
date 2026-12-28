-- CreateEnum
CREATE TYPE "schedule_status" AS ENUM ('GENERATED', 'PUBLISHED', 'ARCHIVED');

-- CreateTable
CREATE TABLE "schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "schedule_status" NOT NULL DEFAULT 'GENERATED',
    "generation_snapshot" JSONB,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "schedule_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "is_working" BOOLEAN NOT NULL DEFAULT false,
    "start_minute" INTEGER,
    "end_minute" INTEGER,
    "break_start_minute" INTEGER,
    "break_end_minute" INTEGER,
    "lunch_break_minutes" INTEGER,
    "is_coverage" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_pendings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "schedule_id" UUID NOT NULL,
    "employee_id" UUID,
    "date" DATE,
    "code" VARCHAR(100) NOT NULL,
    "message" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedule_pendings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_schedules_period" ON "schedules"("period_start", "period_end");

-- CreateIndex
CREATE INDEX "idx_schedules_status" ON "schedules"("status");

-- CreateIndex
CREATE INDEX "idx_schedule_assignments_employee_date" ON "schedule_assignments"("employee_id", "date");

-- CreateIndex
CREATE INDEX "idx_schedule_assignments_schedule_date" ON "schedule_assignments"("schedule_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "unique_schedule_employee_date" ON "schedule_assignments"("schedule_id", "employee_id", "date");

-- CreateIndex
CREATE INDEX "idx_schedule_pendings_schedule" ON "schedule_pendings"("schedule_id");

-- CreateIndex
CREATE INDEX "idx_schedule_pendings_employee" ON "schedule_pendings"("employee_id");

-- AddForeignKey
ALTER TABLE "schedule_assignments" ADD CONSTRAINT "schedule_assignments_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_assignments" ADD CONSTRAINT "schedule_assignments_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_pendings" ADD CONSTRAINT "schedule_pendings_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "schedules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_pendings" ADD CONSTRAINT "schedule_pendings_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;
