-- Data limite de armazenamento de cada escala.
-- A coluna permanece nullable para preservar registros antigos sem snapshot válido.
ALTER TABLE "schedules"
ADD COLUMN "expires_at" TIMESTAMPTZ(6);

-- O mês/ano de referência vem do snapshot original da geração.
-- A escala expira às 00:00 do dia 1º (horário de São Paulo)
-- do segundo mês seguinte ao mês de referência.
UPDATE "schedules"
SET "expires_at" = CASE
  WHEN
    (generation_snapshot->>'month') ~ '^(0?[1-9]|1[0-2])$'
    AND (generation_snapshot->>'year') ~ '^[0-9]{4}$'
  THEN (
    (
      make_date(
        (generation_snapshot->>'year')::INTEGER,
        (generation_snapshot->>'month')::INTEGER,
        1
      )::TIMESTAMP
      + INTERVAL '2 months'
    ) AT TIME ZONE 'America/Sao_Paulo'
  )
  ELSE NULL
END
WHERE
  generation_snapshot IS NOT NULL
  AND jsonb_typeof(generation_snapshot) = 'object';

CREATE INDEX "idx_schedules_expires_at"
ON "schedules" ("expires_at");
