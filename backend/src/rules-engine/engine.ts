/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Fachada que reúne validadores de turnos, folgas semanais, domingos mensais, regras dos homens, folgas individuais e staffing.
- Produz resultados passed/message; não gera escala nem persiste dados.
- Não há política de bloqueio central aqui: a severidade depende do consumidor de cada avaliação.
*/

import {
  validateShift,
  type ShiftType,
} from "./shifts/shift.validator.js";

import {
  validateWeeklyDaysOff,
  type WeeklyDaysOffInput,
} from "./days-off/weekly-days-off.rules.js";

import {
  validateMonthlySundays,
  type MonthlySundayInput,
} from "./sundays/monthly-sundays.rules.js";

import {
  validateMaleDailyStaffing,
  type DailyEmployeeAssignment,
} from "./employees/male-staffing.rules.js";

import {
  validateIndividualDaysOff,
  type IndividualDaysOffInput,
} from "./days-off/individual-days-off.rules.js";

import {
  validateDailyStaffing,
  type DailyStaffingAssignment,
  type DailyStaffingSetting,
} from "./staffing/staffing.rules.js";

export interface RuleResult {
  ruleCode: string;
  passed: boolean;
  message: string;
}

const SHIFT_TYPES: ShiftType[] = [
  "OPENING",
  "CLOSING",
  "SUNDAY_WORKER",
  "SUNDAY",
];

// Valida as definições dos horários.
export function evaluateScheduleRules(): RuleResult[] {
  return SHIFT_TYPES.map((shiftType) => {
    const result = validateShift(shiftType);

    return {
      ruleCode: `SHIFT-${shiftType}`,
      passed: result.valid,
      message: result.message,
    };
  });
}

// Valida as folgas conforme o regime individual.
export interface EmployeeWeeklyDaysOff extends WeeklyDaysOffInput {
  employeeName: string;
}

export function evaluateWeeklyDaysOffRules(
  employees: EmployeeWeeklyDaysOff[],
): RuleResult[] {
  return employees.map((employee) => {
    const result = validateWeeklyDaysOff({
      worksSunday: employee.worksSunday,
      workRegime: employee.workRegime,
      daysOff: employee.daysOff,
    });

    return {
      ruleCode: `WEEKLY-DAYS-OFF-${employee.employeeName}`,
      passed: result.valid,
      message: `${employee.employeeName}: ${result.message}`,
    };
  });
}

// Valida a distribuição mensal dos domingos.
export interface EmployeeMonthlySundays extends MonthlySundayInput {}

export function evaluateMonthlySundayRules(
  employees: EmployeeMonthlySundays[],
): RuleResult[] {
  return employees.map((employee) => {
    const result = validateMonthlySundays(employee);

    return {
      ruleCode: `MONTHLY-SUNDAYS-${employee.employeeName}`,
      passed: result.valid,
      message: result.message,
    };
  });
}

// Valida as folgas dos homens e a presença masculina no fechamento.
export function evaluateMaleStaffingRules(
  assignments: DailyEmployeeAssignment[],
): RuleResult[] {
  return validateMaleDailyStaffing(assignments).map((result) => ({
    ruleCode: result.ruleCode,
    passed: result.valid,
    message: result.message,
  }));
}

// Valida restrições e preferências individuais de folga.
export interface EmployeeIndividualDaysOff extends IndividualDaysOffInput {}

export function evaluateIndividualDaysOffRules(
  employees: EmployeeIndividualDaysOff[],
): RuleResult[] {
  return employees.map((employee) => {
    const result = validateIndividualDaysOff(employee);

    return {
      ruleCode: `INDIVIDUAL-DAYS-OFF-${employee.employeeName}`,
      passed: result.valid,
      message: result.messages.join(" "),
    };
  });
}

// Valida o mínimo de caixas e funcionários operacionais por turno.
export function evaluateDailyStaffingRules(
  assignments: DailyStaffingAssignment[],
  settings: DailyStaffingSetting[],
): RuleResult[] {
  return validateDailyStaffing(assignments, settings).map((result) => ({
    ruleCode: result.ruleCode,
    passed: result.valid,
    message: result.message,
  }));
}
