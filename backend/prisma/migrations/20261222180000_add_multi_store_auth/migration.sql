-- Multi-loja: os dados existentes são preservados e vinculados à Loja 1.

CREATE TABLE "stores" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" VARCHAR(160) NOT NULL,
  "slug" VARCHAR(80) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "stores_slug_key"
ON "stores"("slug");

INSERT INTO "stores" ("id", "name", "slug") VALUES
('11111111-1111-4111-8111-111111111111', 'Avenida Princesa Isabel', 'avenida-princesa-isabel'),
('22222222-2222-4222-8222-222222222222', 'Rua Di Cavalcanti', 'rua-di-cavalcanti'),
('33333333-3333-4333-8333-333333333333', 'Rua Henriqueta de Lisboa', 'rua-henriqueta-de-lisboa');

CREATE TABLE "users" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "store_id" UUID NOT NULL,
  "username" VARCHAR(80) NOT NULL,
  "password_hash" VARCHAR(255) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "users_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "users_store_id_fkey"
    FOREIGN KEY ("store_id")
    REFERENCES "stores"("id")
    ON DELETE CASCADE
    ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "users_username_key"
ON "users"("username");

CREATE INDEX "users_store_id_idx"
ON "users"("store_id");

ALTER TABLE "employees"
ADD COLUMN "store_id" UUID;

ALTER TABLE "store_staffing_settings"
ADD COLUMN "store_id" UUID;

ALTER TABLE "store_calendar_settings"
ADD COLUMN "store_id" UUID;

ALTER TABLE "schedules"
ADD COLUMN "store_id" UUID;

UPDATE "employees"
SET "store_id" = '11111111-1111-4111-8111-111111111111';

UPDATE "store_staffing_settings"
SET "store_id" = '11111111-1111-4111-8111-111111111111';

UPDATE "store_calendar_settings"
SET "store_id" = '11111111-1111-4111-8111-111111111111';

UPDATE "schedules"
SET "store_id" = '11111111-1111-4111-8111-111111111111';

ALTER TABLE "employees"
ALTER COLUMN "store_id" SET NOT NULL;

ALTER TABLE "store_staffing_settings"
ALTER COLUMN "store_id" SET NOT NULL;

ALTER TABLE "store_calendar_settings"
ALTER COLUMN "store_id" SET NOT NULL;

ALTER TABLE "schedules"
ALTER COLUMN "store_id" SET NOT NULL;

ALTER TABLE "employees"
ADD CONSTRAINT "employees_store_id_fkey"
FOREIGN KEY ("store_id")
REFERENCES "stores"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "store_staffing_settings"
ADD CONSTRAINT "store_staffing_settings_store_id_fkey"
FOREIGN KEY ("store_id")
REFERENCES "stores"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

ALTER TABLE "store_calendar_settings"
ADD CONSTRAINT "store_calendar_settings_store_id_fkey"
FOREIGN KEY ("store_id")
REFERENCES "stores"("id")
ON DELETE CASCADE
ON UPDATE CASCADE;

ALTER TABLE "schedules"
ADD CONSTRAINT "schedules_store_id_fkey"
FOREIGN KEY ("store_id")
REFERENCES "stores"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- Corrige a constraint antiga, que também representa um índice único.
ALTER TABLE "store_staffing_settings"
DROP CONSTRAINT IF EXISTS "unique_day_period";

CREATE UNIQUE INDEX IF NOT EXISTS "unique_store_day_period"
ON "store_staffing_settings"("store_id", "day_of_week", "period");

ALTER TABLE "store_calendar_settings"
DROP CONSTRAINT IF EXISTS "store_calendar_settings_date_key";

DROP INDEX IF EXISTS "idx_store_calendar_settings_date";

CREATE UNIQUE INDEX IF NOT EXISTS "unique_store_calendar_date"
ON "store_calendar_settings"("store_id", "date");

DROP INDEX IF EXISTS "idx_schedules_period";

CREATE INDEX IF NOT EXISTS "idx_schedules_store_period"
ON "schedules"("store_id", "period_start", "period_end");