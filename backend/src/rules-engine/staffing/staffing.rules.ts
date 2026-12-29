
import type { Weekday } from "../days-off/weekly-days-off.rules.js";

export type StaffingPeriod = "OPENING" | "CLOSING" | "SUNDAY";

export type StaffingRole = "CASHIER" | "OPERATIONAL" | "BOTH";

export interface DailyStaffingAssignment {
  employeeId: string;
  employeeName: string;
  role: StaffingRole;
  day: Weekday;
  shift: StaffingPeriod;
  isOff: boolean;
  coversBothPeriods?: boolean;
}

export interface DailyStaffingSetting {
  dayOfWeek: Weekday;
  period: StaffingPeriod;
  minimumCashiers: number;
  minimumOperational: number;
}

export interface StaffingValidationResult {
  valid: boolean;
  ruleCode: string;
  message: string;
  required: number;
  assigned: number;
}

export function validateDailyStaffing(
  assignments: DailyStaffingAssignment[],
  settings: DailyStaffingSetting[],
): StaffingValidationResult[] {
  const results: StaffingValidationResult[] = [];

  for (const setting of settings) {
    const assignedEmployees = assignments.filter(
      (employee) =>
        employee.day === setting.dayOfWeek &&
        !employee.isOff &&
        (
          employee.shift === setting.period ||
          (
            setting.period !== "SUNDAY" &&
            employee.coversBothPeriods === true
          )
        ),
    );

    const cashiers = assignedEmployees.filter(
      (employee) => employee.role === "CASHIER" || employee.role === "BOTH",
    );

    const operational = assignedEmployees.filter(
      (employee) => employee.role === "OPERATIONAL" || employee.role === "BOTH",
    );

    const checks = [
      {
        role: "CASHIER",
        required: setting.minimumCashiers,
        assigned: cashiers.length,
        description: "caixas",
      },
      {
        role: "OPERATIONAL",
        required: setting.minimumOperational,
        assigned: operational.length,
        description: "funcionários operacionais",
      },
    ];

    for (const check of checks) {
      const valid = check.assigned >= check.required;

      results.push({
        valid,
        ruleCode: `STAFFING-${setting.dayOfWeek}-${setting.period}-${check.role}`,
        required: check.required,
        assigned: check.assigned,
        message: valid
          ? `${setting.dayOfWeek} - ${setting.period}: mínimo de ${check.description} cumprido (${check.assigned}/${check.required}).`
          : `${setting.dayOfWeek} - ${setting.period}: faltam ${check.required - check.assigned} ${check.description}. Escalados: ${check.assigned}; mínimo: ${check.required}.`,
      });
    }
  }

  return results;
}
