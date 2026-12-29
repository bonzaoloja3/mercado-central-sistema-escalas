/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/

import { describe, expect, it } from "vitest";
import { employeeInputSchema } from "./employee.validation.js";
const valid = { name: "Teste", gender: null, role: "OPERATIONAL", active: true, workRegime: "SIX_BY_ONE", daysNotOff: [], preferredDayOff: null, fixedDayOff: null, worksSunday: true, sundayAlternation: false, shiftPreference: "VARIABLE", covers: [] };
describe("employeeInputSchema", () => {
  it("aceita sexo ainda não informado", () => expect(employeeInputSchema.safeParse(valid).success).toBe(true));
  it("rejeita alternância quando não trabalha domingo", () => expect(employeeInputSchema.safeParse({ ...valid, worksSunday: false, sundayAlternation: true }).success).toBe(false));
  it("aceita o cargo combinado caixa + operacional", () => expect(employeeInputSchema.safeParse({ ...valid, role: "BOTH" }).success).toBe(true));
  it("aceita data final individual válida", () => expect(employeeInputSchema.safeParse({ ...valid, scheduleUntil: "2026-12-20" }).success).toBe(true));
  it("rejeita data final individual inexistente", () => expect(employeeInputSchema.safeParse({ ...valid, scheduleUntil: "2026-02-31" }).success).toBe(false));
  it("exige nome", () => expect(employeeInputSchema.safeParse({ ...valid, name: " " }).success).toBe(false));
});
