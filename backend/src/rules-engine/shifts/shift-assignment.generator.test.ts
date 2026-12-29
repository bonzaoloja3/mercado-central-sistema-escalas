import { describe, expect, it } from "vitest";
import { generateWeeklyShiftAssignments } from "./shift-assignment.generator.js";

describe("cobertura direcionada para abertura", () => {
  it("prioriza abertura quando o funcionário cobre alguém, mesmo com preferência de fechamento", () => {
    const result = generateWeeklyShiftAssignments(
      [{
        employeeId: "coverer",
        employeeName: "Cobertura",
        gender: "WOMAN",
        role: "OPERATIONAL",
        shiftPreference: "CLOSING",
        daysOff: [],
        mustOpenDays: ["MONDAY"],
      }],
      [],
    );

    expect(
      result.assignments.find((item) => item.day === "MONDAY")?.shift,
    ).toBe("OPENING");
  });

  it("mantém preferência de fechamento quando não existe cobertura configurada", () => {
    const result = generateWeeklyShiftAssignments(
      [{
        employeeId: "regular",
        employeeName: "Sem cobertura",
        gender: "WOMAN",
        role: "OPERATIONAL",
        shiftPreference: "CLOSING",
        daysOff: [],
      }],
      [],
    );

    expect(
      result.assignments.find((item) => item.day === "MONDAY")?.shift,
    ).toBe("CLOSING");
  });
});
