/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de consulta, persistência, edição e controle de escalas.
- As validações deste módulo se aplicam ao fluxo de edição/armazenamento e não devem ser confundidas automaticamente com regras usadas na geração inicial.
- Regras de edição podem revalidar folgas, domingos, cobertura, staffing e horários; observar se cada ocorrência gera erro, pendência ou bloqueio de confirmação.
*/


import type { Weekday } from "../../rules-engine/days-off/weekly-days-off.rules.js";

import {
  validateWeeklyDaysOff,
} from "../../rules-engine/days-off/weekly-days-off.rules.js";

import {
  validateMonthlySundays,
} from "../../rules-engine/sundays/monthly-sundays.rules.js";

import {
  generateWeeklyShiftAssignments,
} from "../../rules-engine/shifts/shift-assignment.generator.js";

import type {
  ShiftAssignmentEmployee,
} from "../../rules-engine/shifts/shift-assignment.generator.js";

import {
  generateEmployeeShiftSchedule,
} from "../../rules-engine/shifts/shift-schedule.generator.js";

import type {
  EmployeeDailyShiftInput,
} from "../../rules-engine/shifts/shift-schedule.generator.js";

import type {
  EditableShift,
} from "./schedule-edit.repository.js";

import {
  findScheduleForEditing,
  saveScheduleEdits,
} from "./schedule-edit.repository.js";

import {
  employeeRepository,
} from "../employees/employee.repository.js";

import {
  staffingService,
} from "../settings/staffing.service.js";

type EditMode =
  | "SWAP_EMPLOYEES"
  | "MOVE_OWN_DAY_OFF"
  | "SWAP_MONTHLY_SUNDAYS"
  | "CHANGE_SHIFT";

interface EditRequest {
  scheduleId: string;
  employeeId: string;
  date: string;
  mode: EditMode;
  otherEmployeeId?: string;
  otherDate?: string;
  targetDate?: string;
  manualShift?: "OPENING" | "CLOSING";
  reorganizeShifts: boolean;
  ignoreRules?: boolean;
}

interface EditIssue {
  code: string;
  message: string;
  date?: string;
  employeeId?: string;
}

interface AssignmentChange {
  employeeId: string;
  date: string;
  isWorking: boolean;
  shift: EditableShift | null;
  startMinute: number | null;
  endMinute: number | null;
  breakStartMinute: number | null;
  breakEndMinute: number | null;
  lunchBreakMinutes: number | null;
  isCoverage: boolean;
}

interface EditResult {
  valid: boolean;
  changes: AssignmentChange[];
  issues: EditIssue[];
  affectedDates: string[];
  snapshot: Record<string, any>;
}

const WEEKDAY_NAMES: Record<Weekday, string> = {
  MONDAY: "segunda-feira",
  TUESDAY: "terça-feira",
  WEDNESDAY: "quarta-feira",
  THURSDAY: "quinta-feira",
  FRIDAY: "sexta-feira",
  SATURDAY: "sábado",
  SUNDAY: "domingo",
};

const EDIT_STRUCTURAL_ERROR_CODES = new Set([
  "EDIT_SHIFT_GENERATION",
  "EDIT_SHIFT_ERROR",
]);

// =====================================================
// DATAS E HORÁRIOS
// =====================================================

function dateKey(value: Date | string): string {
  const date =
    value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Data inválida.");
  }

  return date.toISOString().slice(0, 10);
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(
      "A data deve estar no formato AAAA-MM-DD.",
    );
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new Error("Data inválida.");
  }

  return date;
}

function getWeekday(date: string): Weekday {
  const day = parseDate(date).getUTCDay();

  const mapping: Weekday[] = [
    "SUNDAY",
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
  ];

  return mapping[day];
}

function addDays(date: string, amount: number): string {
  const value = parseDate(date);
  value.setUTCDate(value.getUTCDate() + amount);
  return dateKey(value);
}

function getSundayDates(
  start: string,
  end: string,
): string[] {
  const dates: string[] = [];

  for (
    let current = start;
    current <= end;
    current = addDays(current, 1)
  ) {
    if (getWeekday(current) === "SUNDAY") {
      dates.push(current);
    }
  }

  return dates;
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(
  value: number | null | undefined,
): string {
  if (value === null || value === undefined) {
    return "";
  }

  const hours = Math.floor(value / 60);
  const minutes = value % 60;

  return `${String(hours).padStart(2, "0")}:${String(
    minutes,
  ).padStart(2, "0")}`;
}

// =====================================================
// ATRIBUIÇÕES E FUNCIONÁRIOS
// =====================================================

function getAssignment(
  assignments: any[],
  employeeId: string,
  date: string,
): any | undefined {
  return assignments.find(
    (item) =>
      item.employeeId === employeeId &&
      dateKey(item.date) === date,
  );
}

function getEmployee(
  employees: any[],
  employeeId: string,
): any {
  const employee = employees.find(
    (item) => item.id === employeeId,
  );

  if (!employee) {
    throw new Error("Funcionário não encontrado.");
  }

  return employee;
}

function ensureSameRole(
  first: any,
  second: any,
): void {
  if (first.role !== second.role && first.role !== "BOTH" && second.role !== "BOTH") {
    throw new Error(
      "A troca só pode ser feita entre funcionários da mesma função.",
    );
  }
}

function getAssignmentChange(
  assignment: any,
): AssignmentChange {
  return {
    employeeId: assignment.employeeId,
    date: dateKey(assignment.date),
    isWorking: assignment.isWorking,
    shift: assignment.shift as EditableShift | null,
    startMinute: assignment.startMinute ?? null,
    endMinute: assignment.endMinute ?? null,
    breakStartMinute: assignment.breakStartMinute ?? null,
    breakEndMinute: assignment.breakEndMinute ?? null,
    lunchBreakMinutes: assignment.lunchBreakMinutes ?? null,
    isCoverage: assignment.isCoverage ?? false,
  };
}

function assignmentKey(
  employeeId: string,
  date: string,
): string {
  return `${employeeId}::${date}`;
}

function getAssignmentState(assignment: any): string {
  return JSON.stringify({
    isWorking: assignment.isWorking,
    shift: assignment.shift ?? null,
    startMinute: assignment.startMinute ?? null,
    endMinute: assignment.endMinute ?? null,
    breakStartMinute:
      assignment.breakStartMinute ?? null,
    breakEndMinute:
      assignment.breakEndMinute ?? null,
    lunchBreakMinutes:
      assignment.lunchBreakMinutes ?? null,
    isCoverage: assignment.isCoverage ?? false,
  });
}

function copyWorkAssignment(
  destination: any,
  source: any,
): void {
  if (!source.isWorking) {
    throw new Error(
      "Não é possível transferir um turno de uma atribuição que está de folga.",
    );
  }

  destination.isWorking = true;
  destination.shift = source.shift;
  destination.startMinute = source.startMinute;
  destination.endMinute = source.endMinute;
  destination.breakStartMinute =
    source.breakStartMinute ?? null;
  destination.breakEndMinute =
    source.breakEndMinute ?? null;
  destination.lunchBreakMinutes =
    source.lunchBreakMinutes ?? null;
  destination.isCoverage = source.isCoverage ?? false;
}

function clearWorkAssignment(assignment: any): void {
  assignment.isWorking = false;
  assignment.shift = null;
  assignment.startMinute = null;
  assignment.endMinute = null;
  assignment.breakStartMinute = null;
  assignment.breakEndMinute = null;
  assignment.lunchBreakMinutes = null;
  assignment.isCoverage = false;
}

function applyDayOff(
  assignments: any[],
  employeeId: string,
  date: string,
  isOff: boolean,
): void {
  const assignment = getAssignment(
    assignments,
    employeeId,
    date,
  );

  if (!assignment) {
    throw new Error(
      `Não existe atribuição para o funcionário na data ${date}.`,
    );
  }

  if (isOff) {
    clearWorkAssignment(assignment);
    return;
  }

  assignment.isWorking = true;
}

// =====================================================
// SNAPSHOT
// =====================================================

function copySnapshot(
  snapshot: any,
): Record<string, any> {
  return JSON.parse(JSON.stringify(snapshot));
}

function getWeekFromSnapshot(
  snapshot: any,
  date: string,
): any | undefined {
  return snapshot?.weeks?.find((week: any) => {
    const start = dateKey(week.weekStart);
    const end = dateKey(week.weekEnd);

    return date >= start && date <= end;
  });
}

function getWeekDates(week: any): string[] {
  const dates: string[] = [];

  for (
    let current = dateKey(week.weekStart);
    current <= dateKey(week.weekEnd);
    current = addDays(current, 1)
  ) {
    dates.push(current);
  }

  return dates;
}

function getCalendarOptions(week: any): {
  closedDays: Weekday[];
  holidays: any[];
  hasCalendarException: boolean;
} {
  const calendar = week?.calendar ?? {};

  const closedDays: Weekday[] = [
    ...(calendar.closedDays ?? []),
  ];

  const holidays = (calendar.holidays ?? []).map(
    (holiday: any) => ({
      day: holiday.day,
      openingMinute: holiday.openingMinute,
      closingMinute: holiday.closingMinute,
    }),
  );

  return {
    closedDays,
    holidays,
    hasCalendarException:
      closedDays.length > 0 || holidays.length > 0,
  };
}

// =====================================================
// VALIDAÇÕES
// =====================================================

function addIssue(
  issues: EditIssue[],
  code: string,
  message: string,
  date?: string,
  employeeId?: string,
): void {
  issues.push({
    code,
    message,
    date,
    employeeId,
  });
}

function buildMonthlySundayHistory(
  assignments: any[],
  employeeId: string,
  sundayDates: string[],
): boolean[] {
  return sundayDates.map((date) => {
    const assignment = getAssignment(
      assignments,
      employeeId,
      date,
    );

    return assignment?.isWorking === true;
  });
}

function validateMonthlySundayPair(
  employee: any,
  sundayDates: string[],
  assignments: any[],
  previousSundayWork?: boolean,
): string[] {
  if (!employee.gender) {
    return [
      `${employee.name}: não é possível validar a regra mensal de domingos porque o gênero não está configurado.`,
    ];
  }

  const history = buildMonthlySundayHistory(
    assignments,
    employee.id,
    sundayDates,
  );

  const result = validateMonthlySundays({
    employeeName: employee.name,
    gender: employee.gender,
    worksSunday: employee.worksSunday,
    sundaySchedule: history,
    previousSundayWork,
  });

  return result.valid ? [] : [result.message];
}

function validateEmployeeWeek(
  employee: any,
  weekDates: string[],
  assignments: any[],
  issues: EditIssue[],
): void {
  const daysOff = weekDates
    .filter((date) => {
      const assignment = getAssignment(
        assignments,
        employee.id,
        date,
      );

      return assignment && !assignment.isWorking;
    })
    .map(getWeekday);

  const sundayAssignment = weekDates
    .filter((date) => getWeekday(date) === "SUNDAY")
    .map((date) =>
      getAssignment(assignments, employee.id, date),
    )
    .find(Boolean);

  const worksSunday = sundayAssignment
    ? sundayAssignment.isWorking
    : employee.worksSunday;

  const validation = validateWeeklyDaysOff({
    worksSunday,
    workRegime: employee.workRegime,
    daysOff,
  });

  if (!validation.valid) {
    addIssue(
      issues,
      "EDIT_WEEKLY_DAYS_OFF",
      `${employee.name}: ${validation.message}`,
      undefined,
      employee.id,
    );
  }

  const rules = employee.dateOffRules ?? [];

  for (const date of weekDates) {
    const assignment = getAssignment(
      assignments,
      employee.id,
      date,
    );

    if (!assignment) continue;

    const rule = rules.find((item: any) =>
      dateKey(item.date) === date,
    );

    if (!rule) continue;

    if (rule.type === "CANNOT_OFF" && !assignment.isWorking) {
      addIssue(
        issues,
        "EDIT_PROHIBITED_DAY_OFF",
        `${employee.name} não pode folgar em ${date}.`,
        date,
        employee.id,
      );
    }

    if (rule.type === "MUST_OFF" && assignment.isWorking) {
      addIssue(
        issues,
        "EDIT_REQUIRED_DAY_OFF",
        `${employee.name} deveria folgar em ${date}.`,
        date,
        employee.id,
      );
    }
  }
}

// =====================================================
// REORGANIZAÇÃO DE TURNOS
// =====================================================

function reorganizeWeek(
  week: any,
  employees: any[],
  assignments: any[],
  staffingSettings: any[],
  issues: EditIssue[],
): void {
  const weekDates = getWeekDates(week);
  const calendarOptions = getCalendarOptions(week);

  const shiftEmployees: ShiftAssignmentEmployee[] =
    employees.map((employee) => ({
      employeeId: employee.id,
      employeeName: employee.name,
      gender: employee.gender ?? null,
      role: employee.role,
      shiftPreference:
        employee.shiftPreference ?? "VARIABLE",
      daysOff: weekDates
        .filter((date) => {
          const assignment = getAssignment(
            assignments,
            employee.id,
            date,
          );

          return assignment && !assignment.isWorking;
        })
        .map(getWeekday),
    }));

  const shiftResult = generateWeeklyShiftAssignments(
    shiftEmployees,
    staffingSettings,
    calendarOptions.closedDays,
  );

  if (!shiftResult.success) {
    for (const error of shiftResult.errors) {
      addIssue(
        issues,
        "EDIT_SHIFT_GENERATION",
        error.message,
      );
    }

    return;
  }

  for (const pending of shiftResult.pending) {
    addIssue(
      issues,
      "EDIT_SHIFT_STAFFING",
      pending.message,
    );
  }

  for (const assignment of shiftResult.assignments) {
    const date = weekDates.find(
      (item) => getWeekday(item) === assignment.day,
    );

    if (!date) continue;

    const stored = getAssignment(
      assignments,
      assignment.employeeId,
      date,
    );

    if (!stored) continue;

    stored.shift = assignment.shift;
  }

  for (const employee of employees) {
    const weekdayShifts: EmployeeDailyShiftInput[] =
      shiftResult.assignments
        .filter(
          (item) =>
            item.employeeId === employee.id &&
            item.day !== "SUNDAY",
        )
        .map((item) => ({
          day: item.day as Exclude<Weekday, "SUNDAY">,
          shift: item.shift,
        }));

    const input = {
      employeeId: employee.id,
      employeeName: employee.name,
      workRegime: employee.workRegime,
      worksSunday: employee.worksSunday,
      shiftPreference:
        employee.shiftPreference ?? "VARIABLE",
      weekdayShifts,
      lunchBreakMinutes: (
        employee.lunchBreakMinutes === 60 ? 60 : 90
      ) as 60 | 90,
    };

    const result = generateEmployeeShiftSchedule(
      input,
      calendarOptions,
    );

    for (const message of result.errors) {
      addIssue(
        issues,
        "EDIT_SHIFT_ERROR",
        message,
        undefined,
        employee.id,
      );
    }

    for (const message of result.pending) {
      addIssue(
        issues,
        "EDIT_SHIFT_HOURS",
        message,
        undefined,
        employee.id,
      );
    }

    for (const daily of result.dailyShifts) {
      const date = weekDates.find(
        (item) => getWeekday(item) === daily.day,
      );

      if (!date) continue;

      const stored = getAssignment(
        assignments,
        employee.id,
        date,
      );

      if (!stored) continue;

      stored.isWorking = true;
      stored.shift = daily.shift;
      stored.startMinute = timeToMinutes(daily.start);
      stored.endMinute = timeToMinutes(daily.end);
      stored.lunchBreakMinutes = daily.breakMinutes;
      stored.breakStartMinute = null;
      stored.breakEndMinute = null;
    }
  }
}

// =====================================================
// VALIDAÇÃO DE COBERTURA
// =====================================================

function validateDailyStaffing(
  assignments: any[],
  dates: string[],
  staffingSettings: any[],
  issues: EditIssue[],
): void {
  for (const date of dates) {
    const weekday = getWeekday(date);

    if (weekday === "SUNDAY") continue;

    const daily = assignments.filter(
      (item) =>
        dateKey(item.date) === date &&
        item.isWorking,
    );

    const relevantSettings = staffingSettings.filter(
      (setting: any) =>
        setting.dayOfWeek === weekday,
    );

    for (const setting of relevantSettings) {
      const periodAssignments = daily.filter(
        (item) => item.shift === setting.period,
      );

      const cashiers = periodAssignments.filter(
        (item) =>
          item.employee?.role === "CASHIER" || item.employee?.role === "BOTH",
      ).length;

      const operational = periodAssignments.filter(
        (item) =>
          item.employee?.role === "OPERATIONAL" || item.employee?.role === "BOTH",
      ).length;

      if (cashiers < setting.minimumCashiers) {
        addIssue(
          issues,
          "EDIT_DAILY_STAFFING",
          `${WEEKDAY_NAMES[weekday]}: são necessários ${setting.minimumCashiers} caixas em ${setting.period}, mas existem ${cashiers}.`,
          date,
        );
      }

      if (
        operational < setting.minimumOperational
      ) {
        addIssue(
          issues,
          "EDIT_DAILY_STAFFING",
          `${WEEKDAY_NAMES[weekday]}: são necessários ${setting.minimumOperational} operacionais em ${setting.period}, mas existem ${operational}.`,
          date,
        );
      }
    }
  }
}

// =====================================================
// ATUALIZAÇÃO COMPLETA DO SNAPSHOT
// =====================================================

function updateSnapshotSafely(
  snapshot: Record<string, any>,
  assignments: any[],
  affectedWeekDates: Set<string>,
): void {
  for (const week of snapshot.weeks ?? []) {
    const weekDates = getWeekDates(week);

    if (
      !weekDates.some((date) =>
        affectedWeekDates.has(date),
      )
    ) {
      continue;
    }

    const weekAssignments = assignments.filter(
      (item: any) =>
        weekDates.includes(dateKey(item.date)),
    );

    // -------------------------------------------------
    // 1. Atualizar assignments
    // -------------------------------------------------

    if (Array.isArray(week.assignments)) {
      const isDailyAssignmentFormat =
        week.assignments.every(
          (item: any) =>
            item &&
            typeof item === "object" &&
            "employeeId" in item &&
            "date" in item &&
            "isWorking" in item,
        );

      if (isDailyAssignmentFormat) {
        const previousAssignments = new Map(
          week.assignments.map((item: any) => [
            assignmentKey(
              item.employeeId,
              dateKey(item.date),
            ),
            item,
          ]),
        );

        week.assignments = weekAssignments.map(
          (assignment: any) => {
            const key = assignmentKey(
              assignment.employeeId,
              dateKey(assignment.date),
            );

            const previous = previousAssignments.get(key);

            return {
              ...(previous ?? {}),
              employeeId: assignment.employeeId,
              date: dateKey(assignment.date),
              isWorking: assignment.isWorking,
            };
          },
        );
      } else {
        // Formato utilizado pela tela:
        // um registro por funcionário contendo daysOff.
        for (const employeeAssignment of week.assignments) {
          if (
            !employeeAssignment ||
            typeof employeeAssignment.employeeId !== "string" ||
            !Array.isArray(employeeAssignment.daysOff)
          ) {
            continue;
          }

          const employeeDates = weekAssignments.filter(
            (item: any) =>
              item.employeeId === employeeAssignment.employeeId,
          );

          employeeAssignment.daysOff = employeeDates
            .filter((item: any) => !item.isWorking)
            .map((item: any) =>
              getWeekday(dateKey(item.date)),
            );
        }
      }
    }

    // -------------------------------------------------
    // 2. Atualizar shiftAssignments
    // -------------------------------------------------

    if (Array.isArray(week.shiftAssignments)) {
      const previousByKey = new Map(
        week.shiftAssignments.map((item: any) => [
          `${item.employeeId}::${item.day}`,
          item,
        ]),
      );

      week.shiftAssignments = weekAssignments
        .filter(
          (item: any) =>
            item.isWorking && item.shift,
        )
        .map((item: any) => {
          const day = getWeekday(dateKey(item.date));

          const previous = previousByKey.get(
            `${item.employeeId}::${day}`,
          );

          return {
            ...(previous ?? {}),
            employeeId: item.employeeId,
            day,
            shift: item.shift,
          };
        });
    }

    // -------------------------------------------------
    // 3. Atualizar employeeSchedules.dailyShifts
    // -------------------------------------------------

    if (Array.isArray(week.employeeSchedules)) {
      for (const employeeSchedule of week.employeeSchedules) {
        if (
          !employeeSchedule ||
          typeof employeeSchedule.employeeId !== "string"
        ) {
          continue;
        }

        const employeeAssignments = weekAssignments.filter(
          (item: any) =>
            item.employeeId === employeeSchedule.employeeId,
        );

        const previousDailyShifts =
          Array.isArray(employeeSchedule.dailyShifts)
            ? employeeSchedule.dailyShifts
            : [];

        const previousByDay = new Map(
          previousDailyShifts.map((item: any) => [
            item.day,
            item,
          ]),
        );

        employeeSchedule.dailyShifts =
          employeeAssignments
            .filter(
              (item: any) =>
                item.isWorking &&
                item.shift &&
                item.startMinute !== null &&
                item.startMinute !== undefined &&
                item.endMinute !== null &&
                item.endMinute !== undefined,
            )
            .map((item: any) => {
              const day = getWeekday(dateKey(item.date));

              const previous = previousByDay.get(day);

              return {
                ...(previous ?? {}),
                day,
                shift: item.shift,

                // Formato utilizado na tabela.
                start: minutesToTime(item.startMinute),
                end: minutesToTime(item.endMinute),

                // Mantém também os valores numéricos.
                startMinute: item.startMinute,
                endMinute: item.endMinute,

                breakMinutes:
                  item.lunchBreakMinutes ?? 0,

                lunchBreakMinutes:
                  item.lunchBreakMinutes ?? 0,

                breakStartMinute:
                  item.breakStartMinute ?? null,

                breakEndMinute:
                  item.breakEndMinute ?? null,
              };
            });
      }
    }
  }
}

// =====================================================
// PENDÊNCIAS DE EDIÇÃO
// =====================================================

function createEditPendings(
  issues: EditIssue[],
  affectedDates: string[],
): any[] {
  const affectedDateSet = new Set(
    affectedDates.map((date) => date.slice(0, 10)),
  );

  return issues
    .filter((issue) => {
      if (!issue.date) {
        return true;
      }

      const normalizedDate = issue.date.slice(0, 10);

      return affectedDateSet.has(normalizedDate);
    })
    .map((issue) => ({
      employeeId: issue.employeeId ?? null,

      date: issue.date
        ? parseDate(issue.date.slice(0, 10))
        : null,

      code: issue.code.startsWith("EDIT_")
        ? issue.code
        : `EDIT_${issue.code}`,

      message: issue.message,
    }));
}

// =====================================================
// CONSTRUÇÃO DA EDIÇÃO
// =====================================================

async function buildEdit(
  request: EditRequest,
): Promise<EditResult> {
  const schedule = await findScheduleForEditing(
    request.scheduleId,
  );

  if (!schedule) {
    throw new Error("Escala não encontrada.");
  }

  if (schedule.status !== "GENERATED") {
    throw new Error(
      "Somente escalas geradas podem ser editadas. Escalas publicadas ou arquivadas não podem ser alteradas.",
    );
  }

  if (!schedule.generationSnapshot) {
    throw new Error(
      "A escala não possui snapshot de geração.",
    );
  }

  const employees = await employeeRepository.list();

  const employee = getEmployee(
    employees,
    request.employeeId,
  );

  const assignments = schedule.assignments.map(
    (item: any) => ({
      ...item,
      date: dateKey(item.date),
      employee: item.employee,
    }),
  );

  const originalStates = new Map<string, string>();

  for (const item of assignments) {
    originalStates.set(
      assignmentKey(item.employeeId, dateKey(item.date)),
      getAssignmentState(item),
    );
  }

  const snapshot = copySnapshot(
    schedule.generationSnapshot,
  );

  const issues: EditIssue[] = [];
  const affectedDates = new Set<string>();
  let manualShiftOverride: {
    employeeId: string;
    date: string;
    shift: EditableShift;
    startMinute: number | null;
    endMinute: number | null;
    breakStartMinute: number | null;
    breakEndMinute: number | null;
    lunchBreakMinutes: number | null;
  } | null = null;

  const requestedDate = dateKey(request.date);
  const periodStart = dateKey(schedule.periodStart);
  const periodEnd = dateKey(schedule.periodEnd);

  if (
    requestedDate < periodStart ||
    requestedDate > periodEnd
  ) {
    throw new Error(
      "A data informada não pertence ao período da escala.",
    );
  }

  const requestedAssignment = getAssignment(
    assignments,
    employee.id,
    requestedDate,
  );

  if (!requestedAssignment) {
    throw new Error(
      "Não existe atribuição desse funcionário na data selecionada.",
    );
  }

  const weekday = getWeekday(requestedDate);

  // =====================================================
  // ALTERAR SOMENTE O TURNO DO FUNCIONÁRIO
  // =====================================================

  if (request.mode === "CHANGE_SHIFT") {
    if (weekday === "SUNDAY") {
      throw new Error("O domingo possui turno universal e não permite troca entre abertura e fechamento.");
    }

    if (!requestedAssignment.isWorking) {
      throw new Error("Só é possível alterar o turno em um dia que já esteja marcado como trabalho.");
    }

    if (request.manualShift !== "OPENING" && request.manualShift !== "CLOSING") {
      throw new Error("Selecione abertura ou fechamento.");
    }

    if (requestedAssignment.shift === request.manualShift) {
      throw new Error("O funcionário já está nesse turno.");
    }

    const week = getWeekFromSnapshot(snapshot, requestedDate);
    if (!week) {
      throw new Error("Não foi possível localizar a semana da data selecionada.");
    }

    const weekDates = getWeekDates(week);
    const template =
      assignments.find((item) =>
        item.employeeId === employee.id &&
        item.isWorking &&
        item.shift === request.manualShift &&
        dateKey(item.date) !== requestedDate &&
        weekDates.includes(dateKey(item.date))
      ) ??
      assignments.find((item) =>
        item.employeeId === employee.id &&
        item.isWorking &&
        item.shift === request.manualShift &&
        dateKey(item.date) !== requestedDate &&
        dateKey(item.date) >= periodStart &&
        dateKey(item.date) <= periodEnd
      );

    // Primeiro tenta reutilizar um turno equivalente já existente.
    // Se o funcionário ainda não tiver nenhum dia nesse turno (por exemplo,
    // só trabalha no fechamento), calcula o horário pelas regras da semana.
    let shiftTimes: {
      startMinute: number;
      endMinute: number;
      breakMinutes: number | null;
    } | null = template &&
      template.startMinute != null &&
      template.endMinute != null
      ? {
          startMinute: template.startMinute,
          endMinute: template.endMinute,
          breakMinutes: template.lunchBreakMinutes ?? null,
        }
      : null;

    if (!shiftTimes) {
      const generated = generateEmployeeShiftSchedule(
        {
          employeeId: employee.id,
          employeeName: employee.name,
          workRegime: employee.workRegime,
          worksSunday: false,
          shiftPreference: request.manualShift,
          weekdayShifts: [{
            day: weekday as Exclude<Weekday, "SUNDAY">,
            shift: request.manualShift,
          }],
          lunchBreakMinutes: employee.lunchBreakMinutes === 60 ? 60 : 90,
        },
        getCalendarOptions(week),
      );

      const daily = generated.dailyShifts.find(
        (item) => item.day === weekday,
      );

      if (!daily) {
        throw new Error(
          generated.errors[0] ??
          `Não foi possível calcular o horário de ${request.manualShift === "OPENING" ? "abertura" : "fechamento"} para ${employee.name}.`,
        );
      }

      shiftTimes = {
        startMinute: timeToMinutes(daily.start),
        endMinute: timeToMinutes(daily.end),
        breakMinutes: daily.breakMinutes ?? null,
      };
    }

    requestedAssignment.shift = request.manualShift;
    requestedAssignment.startMinute = shiftTimes.startMinute;
    requestedAssignment.endMinute = shiftTimes.endMinute;
    requestedAssignment.breakStartMinute = template?.breakStartMinute ?? null;
    requestedAssignment.breakEndMinute = template?.breakEndMinute ?? null;
    requestedAssignment.lunchBreakMinutes = shiftTimes.breakMinutes;
    requestedAssignment.isCoverage = requestedAssignment.isCoverage ?? false;

    manualShiftOverride = {
      employeeId: employee.id,
      date: requestedDate,
      shift: request.manualShift,
      startMinute: requestedAssignment.startMinute,
      endMinute: requestedAssignment.endMinute,
      breakStartMinute: requestedAssignment.breakStartMinute,
      breakEndMinute: requestedAssignment.breakEndMinute,
      lunchBreakMinutes: requestedAssignment.lunchBreakMinutes,
    };

    affectedDates.add(requestedDate);
  }

  // =====================================================
  // TROCA MENSAL DE DOMINGOS
  // =====================================================

  if (request.mode === "SWAP_MONTHLY_SUNDAYS") {
    if (weekday !== "SUNDAY") {
      throw new Error(
        "A troca mensal só pode ser iniciada a partir de um domingo.",
      );
    }

    if (!request.otherEmployeeId) {
      throw new Error(
        "Selecione outro funcionário para realizar a troca.",
      );
    }

    const other = getEmployee(
      employees,
      request.otherEmployeeId,
    );

    if (other.id === employee.id) {
      throw new Error(
        "Selecione um funcionário diferente.",
      );
    }

    ensureSameRole(employee, other);

    const requestedMonth = requestedDate.slice(0, 7);

    const sundayDates = getSundayDates(
      periodStart,
      periodEnd,
    ).filter((date) => date.startsWith(requestedMonth));

    if (sundayDates.length === 0) {
      throw new Error(
        "Não foram encontrados domingos para o mês selecionado.",
      );
    }

    for (const date of sundayDates) {
      const first = getAssignment(
        assignments,
        employee.id,
        date,
      );

      const second = getAssignment(
        assignments,
        other.id,
        date,
      );

      if (!first || !second) {
        throw new Error(
          `Não existem atribuições dos dois funcionários em ${date}.`,
        );
      }

      const firstWorking = first.isWorking;

      first.isWorking = second.isWorking;
      second.isWorking = firstWorking;

      if (!first.isWorking) {
        clearWorkAssignment(first);
      }

      if (!second.isWorking) {
        clearWorkAssignment(second);
      }

      affectedDates.add(date);
    }

    const firstMessages = validateMonthlySundayPair(
      employee,
      sundayDates,
      assignments,
    );

    const secondMessages = validateMonthlySundayPair(
      other,
      sundayDates,
      assignments,
    );

    for (const message of [
      ...firstMessages,
      ...secondMessages,
    ]) {
      addIssue(
        issues,
        "EDIT_MONTHLY_SUNDAY",
        message,
      );
    }
  }

  // =====================================================
  // TROCA DE FOLGAS ENTRE FUNCIONÁRIOS
  // =====================================================

  else if (request.mode === "SWAP_EMPLOYEES") {
    if (weekday === "SUNDAY") {
      throw new Error(
        "Para domingos, utilize a opção de troca mensal.",
      );
    }

    if (!request.otherEmployeeId) {
      throw new Error(
        "Selecione outro funcionário para realizar a troca.",
      );
    }

    if (!request.otherDate) {
      throw new Error(
        "Selecione qual das folgas do outro funcionário deseja trocar.",
      );
    }

    const other = getEmployee(
      employees,
      request.otherEmployeeId,
    );

    if (other.id === employee.id) {
      throw new Error(
        "Selecione um funcionário diferente.",
      );
    }

    ensureSameRole(employee, other);

    const otherDate = dateKey(request.otherDate);

    if (
      otherDate < periodStart ||
      otherDate > periodEnd
    ) {
      throw new Error(
        "A data escolhida para o outro funcionário não pertence ao período da escala.",
      );
    }

    if (getWeekday(otherDate) === "SUNDAY") {
      throw new Error(
        "A troca semanal não pode utilizar uma folga de domingo.",
      );
    }

    const week = getWeekFromSnapshot(
      snapshot,
      requestedDate,
    );

    if (!week) {
      throw new Error(
        "Não foi possível localizar a semana da data selecionada.",
      );
    }

    if (!getWeekDates(week).includes(otherDate)) {
      throw new Error(
        "A folga escolhida do outro funcionário precisa estar na mesma semana.",
      );
    }

    if (otherDate === requestedDate) {
      throw new Error(
        "Escolha uma data diferente para a folga do outro funcionário.",
      );
    }

    const firstOtherDateAssignment = getAssignment(
      assignments,
      employee.id,
      otherDate,
    );

    const secondRequestedDateAssignment = getAssignment(
      assignments,
      other.id,
      requestedDate,
    );

    const secondOtherDateAssignment = getAssignment(
      assignments,
      other.id,
      otherDate,
    );

    if (
      !firstOtherDateAssignment ||
      !secondRequestedDateAssignment ||
      !secondOtherDateAssignment
    ) {
      throw new Error(
        "Não foram encontradas todas as atribuições necessárias para realizar a troca.",
      );
    }

    if (requestedAssignment.isWorking) {
      throw new Error(
        "A data selecionada precisa ser uma folga atual do primeiro funcionário.",
      );
    }

    if (secondOtherDateAssignment.isWorking) {
      throw new Error(
        "A data escolhida precisa ser uma folga atual do outro funcionário.",
      );
    }

    if (!secondRequestedDateAssignment.isWorking) {
      throw new Error(
        "O outro funcionário também está de folga na primeira data. Escolha uma combinação de folgas válida.",
      );
    }

    if (!firstOtherDateAssignment.isWorking) {
      throw new Error(
        "O primeiro funcionário também está de folga na segunda data. Escolha uma combinação de folgas válida.",
      );
    }

    // Guarda os turnos originais antes da troca.
    const firstDateWork = {
      ...secondRequestedDateAssignment,
    };

    const secondDateWork = {
      ...firstOtherDateAssignment,
    };

    // Primeiro funcionário:
    // trabalha na primeira data e folga na segunda.
    copyWorkAssignment(
      requestedAssignment,
      firstDateWork,
    );

    clearWorkAssignment(
      firstOtherDateAssignment,
    );

    // Segundo funcionário:
    // folga na primeira data e trabalha na segunda.
    clearWorkAssignment(
      secondRequestedDateAssignment,
    );

    copyWorkAssignment(
      secondOtherDateAssignment,
      secondDateWork,
    );

    affectedDates.add(requestedDate);
    affectedDates.add(otherDate);
  }

  // =====================================================
  // TRANSFERIR A PRÓPRIA FOLGA
  // =====================================================

  else if (request.mode === "MOVE_OWN_DAY_OFF") {
    if (!request.targetDate) {
      throw new Error(
        "Informe o dia da mesma semana para o qual deseja transferir a folga.",
      );
    }

    const targetDate = dateKey(request.targetDate);

    const week = getWeekFromSnapshot(
      snapshot,
      requestedDate,
    );

    if (!week) {
      throw new Error(
        "Não foi possível localizar a semana da data selecionada.",
      );
    }

    const weekDates = getWeekDates(week);

    if (!weekDates.includes(targetDate)) {
      throw new Error(
        "A nova folga deve estar dentro da mesma semana.",
      );
    }

    if (targetDate === requestedDate) {
      throw new Error(
        "A nova folga precisa ser em outro dia.",
      );
    }

    const targetAssignment = getAssignment(
      assignments,
      employee.id,
      targetDate,
    );

    if (!targetAssignment) {
      throw new Error(
        "Não existe atribuição do funcionário na data escolhida.",
      );
    }

    if (requestedAssignment.isWorking) {
      throw new Error(
        "A data selecionada não é uma folga atual do funcionário.",
      );
    }

    if (!targetAssignment.isWorking) {
      throw new Error(
        "O dia escolhido já é uma folga do funcionário.",
      );
    }

    // Guarda o turno que será transferido.
    const targetWork = {
      ...targetAssignment,
    };

    copyWorkAssignment(
      requestedAssignment,
      targetWork,
    );

    // Quando a folga é transferida para domingo, o dia útil liberado
    // recebe o turno manual escolhido pelo usuário. Os horários vêm
    // de uma atribuição de referência da mesma semana para evitar
    // inventar jornadas ou intervalos.
    if (getWeekday(targetDate) === "SUNDAY") {
      const selectedShift = request.manualShift ?? "OPENING";
      const template = assignments.find(
        (item) =>
          item.isWorking &&
          item.employeeId === employee.id &&
          item.shift === selectedShift &&
          dateKey(item.date) !== targetDate &&
          getWeekday(dateKey(item.date)) !== "SUNDAY",
      );

      let shiftTimes: {
        startMinute: number;
        endMinute: number;
        lunchBreakMinutes: number | null;
      } | null = template &&
        template.startMinute !== null &&
        template.startMinute !== undefined &&
        template.endMinute !== null &&
        template.endMinute !== undefined
        ? {
            startMinute: template.startMinute,
            endMinute: template.endMinute,
            lunchBreakMinutes: template.lunchBreakMinutes ?? null,
          }
        : null;

      // Se o funcionário não possui outro turno igual no mês, calcula
      // o horário a partir das regras de jornada já existentes no sistema.
      if (!shiftTimes) {
        const weekday = getWeekday(requestedDate);
        if (weekday === "SUNDAY") {
          throw new Error("Não foi possível determinar o dia útil liberado pela transferência.");
        }

        const generated = generateEmployeeShiftSchedule(
          {
            employeeId: employee.id,
            employeeName: employee.name,
            workRegime: employee.workRegime,
            worksSunday: false,
            shiftPreference: selectedShift,
            weekdayShifts: [{ day: weekday, shift: selectedShift }],
            lunchBreakMinutes: employee.lunchBreakMinutes === 60 ? 60 : 90,
          },
          getCalendarOptions(week),
        );
        const daily = generated.dailyShifts.find((item) => item.day === weekday);
        if (!daily) {
          throw new Error(`Não foi possível calcular o turno de ${selectedShift === "OPENING" ? "abertura" : "fechamento"} para ${employee.name}.`);
        }
        shiftTimes = {
          startMinute: timeToMinutes(daily.start),
          endMinute: timeToMinutes(daily.end),
          lunchBreakMinutes: daily.breakMinutes,
        };
      }

      requestedAssignment.shift = selectedShift;
      requestedAssignment.startMinute = shiftTimes.startMinute;
      requestedAssignment.endMinute = shiftTimes.endMinute;
      requestedAssignment.breakStartMinute = template?.breakStartMinute ?? null;
      requestedAssignment.breakEndMinute = template?.breakEndMinute ?? null;
      requestedAssignment.lunchBreakMinutes = shiftTimes.lunchBreakMinutes;
      requestedAssignment.isCoverage = false;
      manualShiftOverride = {
        employeeId: employee.id,
        date: requestedDate,
        shift: selectedShift,
        startMinute: requestedAssignment.startMinute,
        endMinute: requestedAssignment.endMinute,
        breakStartMinute: requestedAssignment.breakStartMinute,
        breakEndMinute: requestedAssignment.breakEndMinute,
        lunchBreakMinutes: requestedAssignment.lunchBreakMinutes,
      };
    }

    clearWorkAssignment(targetAssignment);

    affectedDates.add(requestedDate);
    affectedDates.add(targetDate);
  }

  // =====================================================
  // IDENTIFICAR SEMANAS AFETADAS
  // =====================================================

  const affected = [...affectedDates];

  const affectedWeeks = new Map<string, any>();

  for (const date of affected) {
    const week = getWeekFromSnapshot(
      snapshot,
      date,
    );

    if (week) {
      affectedWeeks.set(
        `${week.weekStart}-${week.weekEnd}`,
        week,
      );
    }
  }

  const activeEmployees = employees.filter(
    (item: any) => item.active,
  );

  const staffingSettings =
    await staffingService.listForRules();

  // =====================================================
  // VALIDAR E REORGANIZAR SEMANAS
  // =====================================================

  for (const week of affectedWeeks.values()) {
    const weekDates = getWeekDates(week);

    for (const item of activeEmployees) {
      validateEmployeeWeek(
        item,
        weekDates,
        assignments,
        issues,
      );
    }

    if (request.reorganizeShifts) {
      reorganizeWeek(
        week,
        activeEmployees,
        assignments,
        staffingSettings,
        issues,
      );

      // A escolha manual explícita prevalece sobre a reorganização automática.
      if (manualShiftOverride) {
        const manualAssignment = getAssignment(
          assignments,
          manualShiftOverride.employeeId,
          manualShiftOverride.date,
        );
        if (manualAssignment) {
          manualAssignment.isWorking = true;
          manualAssignment.shift = manualShiftOverride.shift;
          manualAssignment.startMinute = manualShiftOverride.startMinute;
          manualAssignment.endMinute = manualShiftOverride.endMinute;
          manualAssignment.breakStartMinute = manualShiftOverride.breakStartMinute;
          manualAssignment.breakEndMinute = manualShiftOverride.breakEndMinute;
          manualAssignment.lunchBreakMinutes = manualShiftOverride.lunchBreakMinutes;
          manualAssignment.isCoverage = false;
        }
      }
    }
  }

  // =====================================================
  // IDENTIFICAR ATRIBUIÇÕES MODIFICADAS
  // =====================================================

  const changedAssignments = assignments.filter(
    (item: any) => {
      const key = assignmentKey(
        item.employeeId,
        dateKey(item.date),
      );

      return (
        originalStates.get(key) !==
        getAssignmentState(item)
      );
    },
  );

  const finalAffectedDates = [
    ...new Set(
      changedAssignments.map(
        (item: any) => dateKey(item.date),
      ),
    ),
  ].sort();

  // =====================================================
  // VALIDAR COBERTURA DIÁRIA
  // =====================================================

  const datesToValidate = request.reorganizeShifts
    ? finalAffectedDates
    : affected;

  validateDailyStaffing(
    assignments,
    datesToValidate,
    staffingSettings,
    issues,
  );

  // =====================================================
  // MONTAR ALTERAÇÕES
  // =====================================================

  const changes = changedAssignments.map(
    getAssignmentChange,
  );

  if (changes.length === 0) {
    throw new Error(
      "Nenhuma alteração foi identificada para salvar.",
    );
  }

  // =====================================================
  // ATUALIZAR SNAPSHOT
  // =====================================================

  const affectedWeekDates = new Set<string>();

  for (const date of finalAffectedDates) {
    const week = getWeekFromSnapshot(snapshot, date);

    if (!week) continue;

    for (const weekDate of getWeekDates(week)) {
      affectedWeekDates.add(weekDate);
    }
  }

  updateSnapshotSafely(
    snapshot,
    assignments,
    affectedWeekDates,
  );

  return {
    valid: issues.length === 0,
    changes,
    issues,
    affectedDates: finalAffectedDates,
    snapshot,
  };
}

// =====================================================
// PRÉVIA
// =====================================================

export async function previewScheduleEdit(
  request: EditRequest,
) {
  const result = await buildEdit(request);

  return {
    valid: result.valid,
    changes: result.changes,
    affectedDates: result.affectedDates,
    issues: result.issues,
    requiresConfirmation: result.issues.length > 0,
  };
}

// =====================================================
// CONFIRMAR E SALVAR
// =====================================================

export async function confirmScheduleEdit(
  request: EditRequest,
) {
  const result = await buildEdit(request);

  const structuralIssues = result.issues.filter(
    (issue) =>
      EDIT_STRUCTURAL_ERROR_CODES.has(issue.code),
  );

  if (structuralIssues.length > 0) {
    return {
      saved: false,
      requiresConfirmation: false,
      issues: result.issues,
    };
  }

  if (
    result.issues.length > 0 &&
    !request.ignoreRules
  ) {
    return {
      saved: false,
      requiresConfirmation: true,
      issues: result.issues,
    };
  }

  const pendings = createEditPendings(
    result.issues,
    result.affectedDates,
  );

  await saveScheduleEdits({
    scheduleId: request.scheduleId,
    assignments: result.changes,
    affectedDates: result.affectedDates,
    pendings,
    generationSnapshot: result.snapshot,
  });

  return {
    saved: true,
    affectedDates: result.affectedDates,
    issues: result.issues,
  };
}
