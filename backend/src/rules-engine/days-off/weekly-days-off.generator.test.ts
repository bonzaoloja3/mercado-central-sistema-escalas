import { describe, expect, it } from "vitest";
import { generateWeeklyDaysOff, type WeeklyOffEmployee } from "./weekly-days-off.generator.js";

const baseEmployee: WeeklyOffEmployee = {
  employeeId: "00000000-0000-4000-8000-000000000001",
  employeeName: "Funcionário teste",
  gender: "WOMAN",
  workRegime: "SIX_BY_ONE",
  role: "BOTH",
  daysNotOff: [],
  fixedDayOff: null,
  preferredDayOff: null,
  worksThisSunday: false,
  cannotHaveDayOffWith: [],
};

describe("generateWeeklyDaysOff — melhor esforço", () => {
  it("retorna uma distribuição com aviso quando os mínimos de cobertura inviabilizam as folgas", () => {
    const result = generateWeeklyDaysOff(
      [baseEmployee],
      [],
      { staffingRequirements: [{ day: "MONDAY", role: "CASHIER", minimum: 99 }] },
    );

    expect(result.success).toBe(true);
    expect(result.assignments).toHaveLength(1);
    expect(result.pending.length).toBeGreaterThan(0);
  });

  it("gera alternativa com aviso quando a folga fixa conflita com um dia que não pode folgar", () => {
    const result = generateWeeklyDaysOff([{
      ...baseEmployee,
      fixedDayOff: "MONDAY",
      daysNotOff: ["MONDAY"],
    }]);

    expect(result.success).toBe(true);
    expect(result.assignments).toHaveLength(1);
    expect(result.pending.length).toBeGreaterThan(0);
  });
});
