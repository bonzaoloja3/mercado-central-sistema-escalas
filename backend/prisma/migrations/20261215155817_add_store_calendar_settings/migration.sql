-- CreateEnum
CREATE TYPE "store_calendar_setting_type" AS ENUM ('NO_OFF', 'HOLIDAY', 'ALL_OFF');

-- CreateTable
CREATE TABLE "store_calendar_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "date" DATE NOT NULL,
    "type" "store_calendar_setting_type" NOT NULL,
    "opening_minute" INTEGER,
    "closing_minute" INTEGER,
    "additional_days_off" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_calendar_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "store_calendar_settings_date_key" ON "store_calendar_settings"("date");

-- CreateIndex
CREATE INDEX "idx_store_calendar_settings_date" ON "store_calendar_settings"("date");
