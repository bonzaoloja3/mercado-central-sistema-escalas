/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/


import { z } from "zod";

const weekdays = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;

// =====================================================
// FUNCIONÁRIOS RELACIONADOS
// =====================================================

const employeeIdsSchema = z
  .array(z.string().uuid())
  .default([])
  .refine(
    (ids) => new Set(ids).size === ids.length,
    "Não é permitido selecionar o mesmo funcionário mais de uma vez.",
  );

// =====================================================
// REGRAS INDIVIDUAIS DE FOLGAS POR DATA
// =====================================================

const dateOffRuleSchema = z.object({
  date: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}$/,
      "Informe uma data válida no formato AAAA-MM-DD.",
    ),

  type: z.enum(["CANNOT_OFF", "MUST_OFF"]),
});

// =====================================================
// VALIDAÇÃO PRINCIPAL DO FUNCIONÁRIO
// =====================================================

export const employeeInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),

    gender: z.enum(["WOMAN", "MAN"]).nullable().optional(),

    role: z.enum(["OPERATIONAL", "CASHIER", "BOTH"]),

    active: z.boolean().default(true),

    scheduleUntil: z.string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((value) => {
        const parsed = new Date(`${value}T00:00:00.000Z`);
        return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
      }, "Informe uma data final válida.")
      .nullable()
      .optional()
      .default(null),

    workRegime: z.enum(["SIX_BY_ONE", "FIVE_BY_TWO"]),

    daysNotOff: z.array(z.enum(weekdays)).default([]),

    preferredDayOff: z.enum(weekdays).nullable().optional(),

    fixedDayOff: z.enum(weekdays).nullable().optional(),

    worksSunday: z.boolean().default(true),

    sundayAlternation: z.boolean().default(false),

    shiftPreference: z
      .enum(["OPENING", "CLOSING", "VARIABLE"])
      .default("VARIABLE"),

    lunchBreakMinutes: z
      .union([z.literal(60), z.literal(90)])
      .default(90),

    covers: z.array(z.string().uuid()).default([]),

    cannotHaveDayOffWith: employeeIdsSchema,

    // Calendário individual de folgas.
    dateOffRules: z.array(dateOffRuleSchema).default([]),
  })
  .superRefine((data, ctx) => {
    // -------------------------------------------------
    // ALTERNÂNCIA DE DOMINGOS
    // -------------------------------------------------

    if (!data.worksSunday && data.sundayAlternation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sundayAlternation"],
        message:
          "Não é possível configurar alternância para quem não trabalha aos domingos.",
      });
    }

    // -------------------------------------------------
    // COBERTURA E INCOMPATIBILIDADE
    // -------------------------------------------------

    if (
      data.cannotHaveDayOffWith.some((id) =>
        data.covers.includes(id),
      )
    ) {
      // Cobertura e incompatibilidade de folga são regras independentes.
      // Um mesmo funcionário pode participar das duas configurações.
    }

    // -------------------------------------------------
    // VALIDAR DATAS DO CALENDÁRIO
    // -------------------------------------------------

    const registeredDates = new Set<string>();

    data.dateOffRules.forEach((rule, index) => {
      const [year, month, day] = rule.date
        .split("-")
        .map(Number);

      const parsedDate = new Date(
        Date.UTC(year, month - 1, day),
      );

      const isValidDate =
        parsedDate.getUTCFullYear() === year &&
        parsedDate.getUTCMonth() === month - 1 &&
        parsedDate.getUTCDate() === day;

      if (!isValidDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateOffRules", index, "date"],
          message: "A data informada não existe.",
        });

        return;
      }

      // Impede duas regras para a mesma data,
      // independentemente do tipo escolhido.
      if (registeredDates.has(rule.date)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dateOffRules", index, "date"],
          message:
            "Já existe uma regra cadastrada para esta data.",
        });
      }

      registeredDates.add(rule.date);
    });
  });

// =====================================================
// TIPO EXPORTADO
// =====================================================

export type EmployeeInput = z.infer<
  typeof employeeInputSchema
>;
