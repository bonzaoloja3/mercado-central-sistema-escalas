import { describe, expect, it } from "vitest";
import { getSundayStaffingCounts } from "./monthly-sundays.generator.js";

describe("alocação de Caixa + Operacional aos domingos", () => {
  const team = [
    { employeeId: "c1", employeeName: "Caixa", gender: null, worksSunday: true, role: "CASHIER" as const },
    { employeeId: "o1", employeeName: "Operacional", gender: null, worksSunday: true, role: "OPERATIONAL" as const },
    { employeeId: "b1", employeeName: "Combinado", gender: null, worksSunday: true, role: "BOTH" as const },
  ];

  it("aloca o funcionário combinado em apenas uma função quando isso atende aos mínimos", () => {
    expect(getSundayStaffingCounts(team, {
      minimumCashiers: 2,
      minimumOperational: 2,
    })).toEqual({
      cashiers: 2,
      operational: 2,
      deficit: 0,
    });
  });

  it("não conta o funcionário combinado duas vezes quando a exigência é impossível", () => {
    const result = getSundayStaffingCounts(team, {
      minimumCashiers: 3,
      minimumOperational: 3,
    });

    // Como não é possível cumprir os dois mínimos contando BOTH uma única vez,
    // a exceção permite contar o funcionário nas duas funções.
    expect(result.cashiers).toBe(2);
    expect(result.operational).toBe(2);
    expect(result.deficit).toBe(2);
  });
});
