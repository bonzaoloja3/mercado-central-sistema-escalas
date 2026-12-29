import { describe, expect, it } from "vitest";
import { validateDailyStaffing } from "./staffing.rules.js";

describe("validateDailyStaffing - cargo combinado", () => {
  it("conta o mesmo funcionário BOTH como caixa e operacional no mesmo turno", () => {
    const result = validateDailyStaffing(
      [{
        employeeId: "employee-1",
        employeeName: "Funcionário multifuncional",
        role: "BOTH",
        day: "MONDAY",
        shift: "OPENING",
        isOff: false,
      }],
      [{
        dayOfWeek: "MONDAY",
        period: "OPENING",
        minimumCashiers: 1,
        minimumOperational: 1,
      }],
    );

    expect(result).toHaveLength(2);
    expect(result.every((item) => item.valid)).toBe(true);
    expect(result.map((item) => item.assigned)).toEqual([1, 1]);
  });
});
