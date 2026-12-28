/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { z } from "zod";

const days = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

const periods = ["OPENING", "CLOSING", "UNIVERSAL"] as const;

export const staffingSettingsSchema = z
  .array(
    z.object({
      dayOfWeek: z.enum(days),
      period: z.enum(periods),
      minimumCashiers: z.number().int().min(0).max(99),
      minimumOperational: z.number().int().min(0).max(99),
    })
  )
  .length(13)
  .refine(
    (items) => {
      const keys = items.map(
        (item) => `${item.dayOfWeek}_${item.period}`
      );

      return new Set(keys).size === 13;
    },
    {
      message: "Existem períodos duplicados nas configurações.",
    }
  )
  .refine(
    (items) =>
      items.every((item) =>
        item.dayOfWeek === "SUNDAY"
          ? item.period === "UNIVERSAL"
          : item.period === "OPENING" || item.period === "CLOSING"
      ),
    {
      message: "Os períodos informados não correspondem aos dias.",
    }
  );

export type StaffingSettingInput = z.infer<
  typeof staffingSettingsSchema
>[number];
