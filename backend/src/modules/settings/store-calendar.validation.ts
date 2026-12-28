/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { z } from "zod";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, "A data informada não existe.");

const minuteSchema = z
  .number()
  .int()
  .min(0)
  .max(1440);

const noOffSchema = z.object({
  date: dateSchema,
  type: z.literal("NO_OFF"),
});

const holidaySchema = z
  .object({
    date: dateSchema,
    type: z.literal("HOLIDAY"),
    openingMinute: minuteSchema.optional().nullable(),
    closingMinute: minuteSchema.optional().nullable(),
  })
  .superRefine((data, context) => {
    const opening = data.openingMinute ?? null;
    const closing = data.closingMinute ?? null;

    if ((opening === null) !== (closing === null)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Informe os horários de abertura e fechamento juntos.",
        path: ["closingMinute"],
      });

      return;
    }

    if (opening !== null && closing !== null) {
      if (closing <= opening) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "O fechamento precisa ser posterior à abertura.",
          path: ["closingMinute"],
        });

        return;
      }

      if (closing - opening <= 594) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Os horários especiais só devem ser informados quando o funcionamento superar 9h54.",
          path: ["closingMinute"],
        });
      }
    }
  });

const allOffSchema = z.object({
  date: dateSchema,
  type: z.literal("ALL_OFF"),
  additionalDaysOff: z.union([
    z.literal(1),
    z.literal(2),
  ]),
});

// Usamos z.union porque holidaySchema utiliza superRefine.
export const storeCalendarSettingSchema = z.union([
  noOffSchema,
  holidaySchema,
  allOffSchema,
]);

export const storeCalendarMonthSchema = z.object({
  month: z.coerce.number().int().min(1).max(12),
  year: z.coerce.number().int().min(2000).max(9999),
});

export type StoreCalendarSettingInput = z.infer<
  typeof storeCalendarSettingSchema
>;
