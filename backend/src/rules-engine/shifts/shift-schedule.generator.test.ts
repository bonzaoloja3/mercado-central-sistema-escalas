import { describe, expect, it } from "vitest";
import { generateEmployeeShiftSchedule } from "./shift-schedule.generator.js";

describe("compensação semanal quando trabalha no domingo", () => {
  it("antecipa a entrada do fechamento e completa 42 horas na semana com domingo trabalhado", () => {
    const result = generateEmployeeShiftSchedule({
      employeeId: "employee",
      employeeName: "Funcionário",
      workRegime: "SIX_BY_ONE",
      worksSunday: true,
      shiftPreference: "CLOSING",
      lunchBreakMinutes: 90,
      weekdayShifts: [
        { day: "MONDAY", shift: "CLOSING" },
        { day: "TUESDAY", shift: "CLOSING" },
        { day: "WEDNESDAY", shift: "CLOSING" },
        { day: "THURSDAY", shift: "CLOSING" },
        { day: "FRIDAY", shift: "CLOSING" },
      ],
    });

    const monday = result.dailyShifts.find((item) => item.day === "MONDAY");
    expect(monday?.start).toBe("09:30");
    expect(result.actualWeeklyMinutes).toBe(42 * 60);
    expect(result.expectedWeeklyMinutes).toBe(42 * 60);
    expect(result.differenceMinutes).toBe(0);
  });
});
