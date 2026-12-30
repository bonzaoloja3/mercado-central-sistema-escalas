
/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Orquestra a geração mensal: período/calendário, histórico de domingos, folgas semanais, turnos, horários e consolidação.
- BLOQUEANTES: mês/ano inválidos, ausência de funcionários ativos, período inválido, sobreposição com escala publicada e resultado estruturalmente incompleto.
- CONDICIONAIS: eventos de calendário, domingos fechados, regras individuais por data, histórico de domingos e relações de cobertura.
- FLEXIBILIZAÇÃO/PENDÊNCIAS: quando as regras entram em conflito, gera a melhor escala completa possível e registra as violações; resultados estruturalmente incompletos continuam bloqueados.
- Observação: este arquivo coordena regras implementadas em outros módulos; não assumir que toda regra consultada aqui é bloqueante.
- OBRIGATÓRIAS: passa os mínimos de caixas e operacionais de abertura + fechamento ao gerador de folgas, para que a distribuição semanal preserve pessoal suficiente antes da definição dos turnos.
*/

import { Prisma } from "@prisma/client";

import { employeeRepository } from "../modules/employees/employee.repository.js";
import { staffingService } from "../modules/settings/staffing.service.js";
import { storeCalendarRepository } from "../modules/settings/store-calendar.repository.js";

import {
  createSchedule,
  findSchedulesByPeriod,
  findPreviousSchedule,
  findSundayHistory,
  findLastSundayAssignmentsBefore,
  type CreateScheduleAssignmentInput,
} from "../modules/schedules/schedule.repository.js";

import {
  generateMonthlySundays,
  getSundayStaffingCounts,
  type MonthlySundayEmployee,
  type MonthlySundayCoverageRelation,
  type MonthlySundayStaffingRequirement,
  type PreviousSundayWork,
  type MonthlySundayAssignment,
  type FixedSundayWork,
} from "./sundays/monthly-sundays.generator.js";

import {
  generateWeeklyDaysOff,
  type WeeklyOffEmployee,
  type WeeklyOffCoverageRelation,
} from "./days-off/weekly-days-off.generator.js";

import type { Weekday } from "./days-off/weekly-days-off.rules.js";

import { getCalendarWeeks } from "./calendar/calendar-weeks.js";

import {
  generateWeeklyShiftAssignments,
  type ShiftAssignmentEmployee,
} from "./shifts/shift-assignment.generator.js";

import {
  generateEmployeeShiftSchedule,
  type EmployeeShiftScheduleResult,
  type EmployeeHolidaySetting,
} from "./shifts/shift-schedule.generator.js";

import {
  validateDailyStaffing,
  type DailyStaffingAssignment,
  type DailyStaffingSetting,
  type StaffingRole,
} from "./staffing/staffing.rules.js";

// =====================================================
// TIPOS
// =====================================================

interface MonthlySundayData {
  month: number;
  year: number;
  sundayDates: string[];
  openSundayDates: string[];
  assignments: MonthlySundayAssignment[];
  pending: string[];
  totalPenalty: number;
}

type RegisteredEmployee = Awaited<
  ReturnType<typeof employeeRepository.list>
>[number];

type StoreCalendarEvent = Awaited<
  ReturnType<typeof storeCalendarRepository.listByMonth>
>[number];

type CalendarEventType = "NO_OFF" | "HOLIDAY" | "ALL_OFF";

type SundayHistory = Awaited<
  ReturnType<typeof findSundayHistory>
>;

interface WeekCalendarData {
  events: StoreCalendarEvent[];
  closedDays: Weekday[];
  allOffEvents: StoreCalendarEvent[];
  noOffEvents: StoreCalendarEvent[];
  holidayEvents: StoreCalendarEvent[];
  sundayClosed: boolean;
  additionalDaysOff: number | undefined;
}

interface PeriodSnapshot {
  month?: number;
  year?: number;
  periodStart?: string;
  periodEnd?: string;
}

// =====================================================
// CONSTANTES
// =====================================================

const WEEKDAY_BY_INDEX: Weekday[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

const MAX_HISTORY_LOOKBACK = 120;

// Exceção exclusiva do Felipe na Loja 3.
// Ele cobre abertura e fechamento, mas continua sendo
// apenas um funcionário e mantém uma única atribuição diária.
const FELIPE_LOJA_3_STORE_ID =
  "33333333-3333-4333-8333-333333333333";

function isFelipeLoja3(
  employee: RegisteredEmployee,
): boolean {
  return (
    employee.storeId === FELIPE_LOJA_3_STORE_ID &&
    employee.name.trim().toLocaleLowerCase("pt-BR") ===
      "felipe"
  );
}

// =====================================================
// DATAS
// =====================================================

function formatDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function normalizeDate(value: Date | string): string {
  if (typeof value === "string") {
    return value.slice(0, 10);
  }

  return formatDate(value);
}

function getDateFromString(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day));
}

function addDays(value: string, days: number): string {
  const date = getDateFromString(value);
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

function getMonthKey(value: string): string {
  return value.slice(0, 7);
}

function getMonthBounds(month: number, year: number) {
  return {
    start: `${year}-${String(month).padStart(2, "0")}-01`,
    end: formatDate(new Date(Date.UTC(year, month, 0))),
  };
}

function getWeekdayFromDateString(value: string): Weekday {
  return WEEKDAY_BY_INDEX[
    getDateFromString(value).getUTCDay()
  ];
}

function getMonthSundayDates(
  month: number,
  year: number,
): string[] {
  const lastDay = new Date(
    Date.UTC(year, month, 0),
  ).getUTCDate();

  const sundays: string[] = [];

  for (let day = 1; day <= lastDay; day++) {
    const date = new Date(
      Date.UTC(year, month - 1, day),
    );

    if (date.getUTCDay() === 0) {
      sundays.push(formatDate(date));
    }
  }

  return sundays;
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);

  return hours * 60 + minutes;
}

// =====================================================
// AUXILIARES
// =====================================================

function uniqueMessages(messages: string[]): string[] {
  return [...new Set(messages.filter(Boolean))];
}

function getCalendarEventDate(
  event: StoreCalendarEvent,
): string {
  return formatDate(event.date);
}

function getCalendarEventType(
  event: StoreCalendarEvent,
): CalendarEventType {
  return event.type as CalendarEventType;
}

function getSundayStaffingRequirement(
  settings: DailyStaffingSetting[],
): MonthlySundayStaffingRequirement {
  const setting = settings.find(
    (item) =>
      item.dayOfWeek === "SUNDAY" &&
      item.period === "SUNDAY",
  );

  return {
    minimumCashiers: setting?.minimumCashiers ?? 0,
    minimumOperational: setting?.minimumOperational ?? 0,
  };
}

function getSnapshot(
  snapshot: Prisma.JsonValue,
): PeriodSnapshot {
  if (
    !snapshot ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot)
  ) {
    return {};
  }

  return snapshot as PeriodSnapshot;
}

// =====================================================
// CALENDÁRIO
// =====================================================

async function loadCalendarMonths(
  monthKeys: string[],
): Promise<Map<string, StoreCalendarEvent[]>> {
  const result = new Map<string, StoreCalendarEvent[]>();

  for (const key of [...new Set(monthKeys)]) {
    const [year, month] = key.split("-").map(Number);

    const events = await storeCalendarRepository.listByMonth(
      month,
      year,
    );

    result.set(key, events);
  }

  return result;
}

function getEventsForWeek(
  calendar: Map<string, StoreCalendarEvent[]>,
  weekStart: string,
  weekEnd: string,
): StoreCalendarEvent[] {
  const result: StoreCalendarEvent[] = [];

  for (const events of calendar.values()) {
    for (const event of events) {
      const date = getCalendarEventDate(event);

      if (date >= weekStart && date <= weekEnd) {
        result.push(event);
      }
    }
  }

  return result;
}

function getWeekCalendarData(
  events: StoreCalendarEvent[],
): WeekCalendarData {
  const allOffEvents = events.filter(
    (event) => getCalendarEventType(event) === "ALL_OFF",
  );

  const noOffEvents = events.filter(
    (event) => getCalendarEventType(event) === "NO_OFF",
  );

  const holidayEvents = events.filter(
    (event) => getCalendarEventType(event) === "HOLIDAY",
  );

  const closedDays = [
    ...new Set(
      allOffEvents.map((event) =>
        getWeekdayFromDateString(getCalendarEventDate(event)),
      ),
    ),
  ];

  return {
    events,
    closedDays,
    allOffEvents,
    noOffEvents,
    holidayEvents,
    sundayClosed: closedDays.includes("SUNDAY"),
    additionalDaysOff: undefined,
  };
}

// =====================================================
// FUNCIONÁRIOS E REGRAS DOMINICAIS
// =====================================================

function getMonthlySundayEmployees(
  employees: RegisteredEmployee[],
  calendar: Map<string, StoreCalendarEvent[]>,
  periodStart: string,
  periodEnd: string,
): MonthlySundayEmployee[] {
  const noOffSundayDates = new Set<string>();

  for (const events of calendar.values()) {
    for (const event of events) {
      const date = getCalendarEventDate(event);

      if (
        getCalendarEventType(event) === "NO_OFF" &&
        getWeekdayFromDateString(date) === "SUNDAY"
      ) {
        noOffSundayDates.add(date);
      }
    }
  }

  return employees.map((employee) => {
    const rulesByDate = new Map<
      string,
      "CANNOT_OFF" | "MUST_OFF"
    >();

    for (const rule of employee.dateOffRules ?? []) {
      const date = formatDate(rule.date);
      const current = rulesByDate.get(date);

      if (!current || rule.type === "CANNOT_OFF") {
        rulesByDate.set(date, rule.type);
      }
    }

    for (const date of noOffSundayDates) {
      rulesByDate.set(date, "CANNOT_OFF");
    }

    // A folga fixa de domingo é uma restrição semanal recorrente.
    // Ela prevalece sobre a alternância mensal, que será reportada como
    // pendência por incompatibilidade entre as duas regras.
    if (employee.fixedDayOff === "SUNDAY") {
      for (const monthKey of calendar.keys()) {
        const [calendarYear, calendarMonth] = monthKey.split("-").map(Number);
        for (const sundayDate of getMonthSundayDates(calendarMonth, calendarYear)) {
          if (sundayDate >= periodStart && sundayDate <= periodEnd) {
            rulesByDate.set(sundayDate, "MUST_OFF");
          }
        }
      }
    }

    // scheduleUntil é inclusivo: a última data cadastrada deve continuar
    // disponível para trabalho, inclusive quando cair em um domingo.
    const scheduleUntil = (employee as typeof employee & { scheduleUntil?: Date | null }).scheduleUntil;
    if (scheduleUntil) {
      const finalWorkDate = normalizeDate(scheduleUntil);
      if (
        finalWorkDate >= periodStart &&
        finalWorkDate <= periodEnd &&
        getWeekdayFromDateString(finalWorkDate) === "SUNDAY"
      ) {
        rulesByDate.set(finalWorkDate, "CANNOT_OFF");
      }
    }

    return {
      employeeId: employee.id,
      employeeName: employee.name,
      gender:
        employee.gender === "MAN" ||
        employee.gender === "WOMAN"
          ? employee.gender
          : null,
      worksSunday: employee.worksSunday,
      role: employee.role as StaffingRole,
      fixedDayOff: employee.fixedDayOff,
      preferredDayOff: employee.preferredDayOff,
      dateOffRules: Array.from(
        rulesByDate.entries(),
      ).map(([date, type]) => ({ date, type })),
    };
  });
}

function getHolidaySettingsForWeek(
  events: StoreCalendarEvent[],
): EmployeeHolidaySetting[] {
  return events.flatMap((event) => {
    const day = getWeekdayFromDateString(
      getCalendarEventDate(event),
    );

    if (
      day === "SUNDAY" ||
      typeof event.openingMinute !== "number" ||
      typeof event.closingMinute !== "number"
    ) {
      return [];
    }

    return [{
      day,
      openingMinute: event.openingMinute,
      closingMinute: event.closingMinute,
    }];
  });
}

function getEmployeeDateRulesForWeek(
  employee: RegisteredEmployee,
  weekStart: string,
  weekEnd: string,
  noOffEvents: StoreCalendarEvent[],
): {
  mustOffDays: Weekday[];
  cannotOffDays: Weekday[];
} {
  const rules = (employee.dateOffRules ?? []).filter((rule) => {
    const date = formatDate(rule.date);
    return date >= weekStart && date <= weekEnd;
  });

  const mustOff = rules
    .filter((rule) => rule.type === "MUST_OFF")
    .map((rule) =>
      getWeekdayFromDateString(formatDate(rule.date)),
    );

  const cannotOff = rules
    .filter((rule) => rule.type === "CANNOT_OFF")
    .map((rule) =>
      getWeekdayFromDateString(formatDate(rule.date)),
    );

  for (const event of noOffEvents) {
    const date = getCalendarEventDate(event);

    if (date >= weekStart && date <= weekEnd) {
      cannotOff.push(getWeekdayFromDateString(date));
    }
  }

  const cannotOffSet = new Set(cannotOff);

  return {
    mustOffDays: [
      ...new Set(mustOff.filter((day) => !cannotOffSet.has(day))),
    ],
    cannotOffDays: [...cannotOffSet],
  };
}

// =====================================================
// HISTÓRICO DOMINICAL
// =====================================================

function createPreviousSundayWork(
  assignments: MonthlySundayAssignment[],
  sundayIndex: number,
): PreviousSundayWork {
  const result: PreviousSundayWork = {};

  for (const assignment of assignments) {
    result[assignment.employeeId] =
      assignment.sundaySchedule[sundayIndex] ?? false;
  }

  return result;
}

function getClosedSundayDates(
  calendar: Map<string, StoreCalendarEvent[]>,
): Set<string> {
  const result = new Set<string>();

  for (const events of calendar.values()) {
    for (const event of events) {
      const date = getCalendarEventDate(event);

      if (
        getCalendarEventType(event) === "ALL_OFF" &&
        getWeekdayFromDateString(date) === "SUNDAY"
      ) {
        result.add(date);
      }
    }
  }

  return result;
}

function createFixedSundayWork(
  history: SundayHistory,
  calendar: Map<string, StoreCalendarEvent[]>,
  periodStart: string,
  excludedScheduleId?: string,
): FixedSundayWork {
  const result: FixedSundayWork = {};
  const closedSundays = getClosedSundayDates(calendar);

  for (const record of history) {
    if (
      excludedScheduleId &&
      record.scheduleId === excludedScheduleId
    ) {
      continue;
    }

    if (record.date >= periodStart) {
      continue;
    }

    if (closedSundays.has(record.date)) {
      continue;
    }

    if (!result[record.employeeId]) {
      result[record.employeeId] = {};
    }

    result[record.employeeId][record.date] =
      record.isWorking;
  }

  return result;
}

async function getPreviousSundayWork(
  firstMonthDate: string,
  calendar: Map<string, StoreCalendarEvent[]>,
): Promise<PreviousSundayWork> {
  const result: PreviousSundayWork = {};

  let cursor = firstMonthDate;

  for (
    let attempt = 0;
    attempt < MAX_HISTORY_LOOKBACK;
    attempt++
  ) {
    const records = await findLastSundayAssignmentsBefore(cursor);

    if (records.length === 0) {
      break;
    }

    const monthsToLoad = new Set(
      records.map((record) => getMonthKey(record.date)),
    );

    const missingMonths = [...monthsToLoad].filter(
      (key) => !calendar.has(key),
    );

    if (missingMonths.length > 0) {
      const extraCalendar = await loadCalendarMonths(missingMonths);

      for (const [key, events] of extraCalendar) {
        calendar.set(key, events);
      }
    }

    const closedSundays = getClosedSundayDates(calendar);

    let earliestClosedDate: string | null = null;

    for (const record of records) {
      if (result[record.employeeId] !== undefined) {
        continue;
      }

      if (closedSundays.has(record.date)) {
        if (
          earliestClosedDate === null ||
          record.date < earliestClosedDate
        ) {
          earliestClosedDate = record.date;
        }

        continue;
      }

      result[record.employeeId] = record.isWorking;
    }

    if (earliestClosedDate === null) {
      break;
    }

    cursor = earliestClosedDate;
  }

  return result;
}

// =====================================================
// EXPANDIR DISTRIBUIÇÃO DOMINICAL
// =====================================================

function expandMonthlySundayAssignments(
  assignments: MonthlySundayAssignment[],
  allSundayDates: string[],
  openSundayDates: string[],
): MonthlySundayAssignment[] {
  const indexByDate = new Map(
    openSundayDates.map((date, index) => [date, index]),
  );

  return assignments.map((assignment) => {
    const regularSundaySchedule = allSundayDates.map((date) => {
      const index = indexByDate.get(date);

      return index === undefined
        ? false
        : assignment.regularSundaySchedule[index] ?? false;
    });

    const coverageSundays = allSundayDates.map((date) => {
      const index = indexByDate.get(date);

      return index === undefined
        ? false
        : assignment.coverageSundays[index] ?? false;
    });

    const sundaySchedule = allSundayDates.map((date) => {
      const index = indexByDate.get(date);

      return index === undefined
        ? false
        : assignment.sundaySchedule[index] ?? false;
    });

    const sundaysWorked = sundaySchedule.filter(Boolean).length;

    return {
      ...assignment,
      regularSundaySchedule,
      coverageSundays,
      sundaySchedule,
      sundaysWorked,
      sundaysOff: openSundayDates.length - sundaysWorked,
    };
  });
}

function createEmptyMonthlySundayAssignments(
  employees: MonthlySundayEmployee[],
): MonthlySundayAssignment[] {
  return employees.map((employee) => ({
    employeeId: employee.employeeId,
    employeeName: employee.employeeName,
    gender: employee.gender,
    regularSundaySchedule: [],
    coverageSundays: [],
    sundaySchedule: [],
    sundaysWorked: 0,
    sundaysOff: 0,
  }));
}

// =====================================================
// CONSOLIDAR DOMINGOS DO PERÍODO COMPLETO
// =====================================================

function buildPeriodSundayAssignments(
  periodSundayDates: string[],
  monthlyResults: Map<string, MonthlySundayData>,
  employees: MonthlySundayEmployee[],
  closedSundayDates: Set<string>,
): MonthlySundayAssignment[] {
  const monthlyAssignmentByEmployee = new Map<
    string,
    Map<string, MonthlySundayAssignment>
  >();

  for (const [monthKey, monthly] of monthlyResults) {
    const assignmentsByEmployee = new Map<
      string,
      MonthlySundayAssignment
    >();

    for (const assignment of monthly.assignments) {
      assignmentsByEmployee.set(
        assignment.employeeId,
        assignment,
      );
    }

    monthlyAssignmentByEmployee.set(
      monthKey,
      assignmentsByEmployee,
    );
  }

  return employees.map((employee) => {
    const regularSundaySchedule: boolean[] = [];
    const coverageSundays: boolean[] = [];
    const sundaySchedule: boolean[] = [];

    let sundaysWorked = 0;
    let sundaysOff = 0;

    for (const date of periodSundayDates) {
      const monthKey = getMonthKey(date);

      const assignment = monthlyAssignmentByEmployee
        .get(monthKey)
        ?.get(employee.employeeId);

      const monthly = monthlyResults.get(monthKey);

      const sundayIndex =
        monthly?.sundayDates.indexOf(date) ?? -1;

      const regular =
        assignment && sundayIndex >= 0
          ? assignment.regularSundaySchedule[sundayIndex] ?? false
          : false;

      const coverage =
        assignment && sundayIndex >= 0
          ? assignment.coverageSundays[sundayIndex] ?? false
          : false;

      const working =
        assignment && sundayIndex >= 0
          ? assignment.sundaySchedule[sundayIndex] ?? false
          : false;

      regularSundaySchedule.push(regular);
      coverageSundays.push(coverage);
      sundaySchedule.push(working);

      if (closedSundayDates.has(date)) {
        continue;
      }

      if (working) {
        sundaysWorked++;
      } else {
        sundaysOff++;
      }
    }

    return {
      employeeId: employee.employeeId,
      employeeName: employee.employeeName,
      gender: employee.gender,
      regularSundaySchedule,
      coverageSundays,
      sundaySchedule,
      sundaysWorked,
      sundaysOff,
    };
  });
}

// =====================================================
// VALIDAÇÃO DOMINICAL
// =====================================================

function validateSundayStaffing(
  employees: RegisteredEmployee[],
  assignments: MonthlySundayAssignment[],
  sundayIndex: number,
  settings: DailyStaffingSetting[],
  sundayClosed: boolean,
): string[] {
  if (sundayClosed) return [];

  const setting = settings.find(
    (item) =>
      item.dayOfWeek === "SUNDAY" &&
      item.period === "SUNDAY",
  );

  if (!setting) return [];

  const scheduledIds = new Set(
    assignments
      .filter((item) => item.sundaySchedule[sundayIndex])
      .map((item) => item.employeeId),
  );

  const scheduled = employees.filter(
    (employee) => scheduledIds.has(employee.id),
  );

  const counts = getSundayStaffingCounts(
    scheduled.map((employee) => ({
      employeeId: employee.id,
      employeeName: employee.name,
      gender: employee.gender,
      worksSunday: employee.worksSunday,
      role: employee.role as StaffingRole,
    })),
    {
      minimumCashiers: setting.minimumCashiers,
      minimumOperational: setting.minimumOperational,
    },
  );
  const { cashiers, operational } = counts;

  const pending: string[] = [];

  if (cashiers < setting.minimumCashiers) {
    pending.push(
      `Domingo: são necessários pelo menos ${setting.minimumCashiers} caixas, mas foram escalados ${cashiers}.`,
    );
  }

  if (operational < setting.minimumOperational) {
    pending.push(
      `Domingo: são necessários pelo menos ${setting.minimumOperational} operacionais, mas foram escalados ${operational}.`,
    );
  }

  return pending;
}

// =====================================================
// CONVERSÃO DOS HORÁRIOS PARA O BANCO
// =====================================================

function buildScheduleAssignments(
  employees: RegisteredEmployee[],
  weeks: any[],
): CreateScheduleAssignmentInput[] {
  const result: CreateScheduleAssignmentInput[] = [];

  for (const week of weeks) {
    const shiftsByEmployeeAndDay = new Map<
      string,
      { shift: "OPENING" | "CLOSING"; isCoverage: boolean }
    >();

    for (const assignment of week.shiftAssignments ?? []) {
      shiftsByEmployeeAndDay.set(
        `${assignment.employeeId}:${assignment.day}`,
        {
          shift: assignment.shift,
          isCoverage: assignment.isCoverage ?? false,
        },
      );
    }

    const dailyByEmployeeAndDay = new Map<string, any>();

    for (const schedule of week.employeeSchedules ?? []) {
      for (const daily of schedule.dailyShifts ?? []) {
        dailyByEmployeeAndDay.set(
          `${schedule.employeeId}:${daily.day}`,
          daily,
        );
      }
    }

    const sundayByEmployee = new Map<
      string,
      { isWorking: boolean; isCoverage: boolean }
    >();

    const monthly = week.monthlyAssignments as
      | MonthlySundayAssignment[]
      | undefined;

    const sundayIndex = Number(week.sundayIndex);

    for (const assignment of monthly ?? []) {
      sundayByEmployee.set(assignment.employeeId, {
        isWorking:
          sundayIndex >= 0
            ? assignment.sundaySchedule[sundayIndex] ?? false
            : false,
        isCoverage:
          sundayIndex >= 0
            ? assignment.coverageSundays[sundayIndex] ?? false
            : false,
      });
    }

    const currentDate = getDateFromString(week.weekStart);
    const endDate = getDateFromString(week.weekEnd);

    while (currentDate <= endDate) {
      const date = formatDate(currentDate);
      const day = getWeekdayFromDateString(date);

      for (const employee of employees) {
        if (day === "SUNDAY") {
          const sunday = sundayByEmployee.get(employee.id);
          const daily = dailyByEmployeeAndDay.get(
            `${employee.id}:SUNDAY`,
          );

          const isWorking = sunday?.isWorking ?? false;

          if (isWorking && !daily) {
            throw new Error(
              `${employee.name}: domingo ${date} está marcado como trabalhado, mas não possui horário diário.`,
            );
          }

          result.push({
            employeeId: employee.id,
            date,
            isWorking,
            shift: isWorking ? "SUNDAY" : null,
            startMinute:
              isWorking && daily
                ? timeToMinutes(daily.start)
                : null,
            endMinute:
              isWorking && daily
                ? timeToMinutes(daily.end)
                : null,
            lunchBreakMinutes: isWorking
              ? daily?.breakMinutes ?? null
              : null,
            breakStartMinute: null,
            breakEndMinute: null,
            isCoverage: sunday?.isCoverage ?? false,
          });

          continue;
        }

        const closed = (
          week.calendar?.closedDays ?? []
        ).includes(day);

        const shift = shiftsByEmployeeAndDay.get(
          `${employee.id}:${day}`,
        );

        const daily = dailyByEmployeeAndDay.get(
          `${employee.id}:${day}`,
        );

        const isWorking = !closed && Boolean(shift && daily);

        result.push({
          employeeId: employee.id,
          date,
          isWorking,
          shift: isWorking ? shift!.shift : null,
          startMinute: isWorking
            ? timeToMinutes(daily.start)
            : null,
          endMinute: isWorking
            ? timeToMinutes(daily.end)
            : null,
          lunchBreakMinutes: isWorking
            ? daily.breakMinutes
            : null,
          breakStartMinute: null,
          breakEndMinute: null,
          isCoverage: isWorking
            ? shift!.isCoverage
            : false,
        });
      }

      currentDate.setUTCDate(currentDate.getUTCDate() + 1);
    }
  }

  const unique = new Map<string, CreateScheduleAssignmentInput>();

  for (const assignment of result) {
    const date = normalizeDate(assignment.date);

    unique.set(
      `${assignment.employeeId}:${date}`,
      {
        ...assignment,
        date,
      },
    );
  }

  return [...unique.values()];
}

// =====================================================
// DEFINIÇÃO DO PERÍODO
// =====================================================

async function resolveSchedulePeriod(
  month: number,
  year: number,
): Promise<{
  periodStart: string;
  existingScheduleId?: string;
  error?: string;
}> {
  const bounds = getMonthBounds(month, year);

  const intersectingSchedules = await findSchedulesByPeriod(
    bounds.start,
    bounds.end,
  );

  const activeSchedules = intersectingSchedules.filter(
    (schedule) => schedule.status !== "ARCHIVED",
  );

  const matchingSchedule = activeSchedules
    .filter((schedule) => {
      const snapshot = getSnapshot(schedule.generationSnapshot);

      return (
        snapshot.month === month &&
        snapshot.year === year
      );
    })
    .sort((a, b) => {
      if (b.version !== a.version) {
        return b.version - a.version;
      }

      return (
        new Date(b.generatedAt).getTime() -
        new Date(a.generatedAt).getTime()
      );
    })[0];

  if (matchingSchedule) {
    if (matchingSchedule.status === "PUBLISHED") {
      return {
        periodStart: normalizeDate(matchingSchedule.periodStart),
        existingScheduleId: matchingSchedule.id,
        error:
          "Este período já possui uma escala publicada. A escala publicada foi preservada e não será substituída.",
      };
    }

    return {
      periodStart: normalizeDate(matchingSchedule.periodStart),
      existingScheduleId: matchingSchedule.id,
    };
  }

  const publishedOverlap = activeSchedules.find(
    (schedule) =>
      schedule.status === "PUBLISHED" &&
      normalizeDate(schedule.periodStart) <= bounds.end &&
      normalizeDate(schedule.periodEnd) >= bounds.start,
  );

  if (publishedOverlap) {
    return {
      periodStart: bounds.start,
      error:
        `Já existe uma escala publicada entre ${normalizeDate(publishedOverlap.periodStart)} e ${normalizeDate(publishedOverlap.periodEnd)}. Não é possível gerar outro período sobreposto.`,
    };
  }

  const crossingPrevious = activeSchedules
    .filter((schedule) => {
      const start = normalizeDate(schedule.periodStart);
      const end = normalizeDate(schedule.periodEnd);

      return start < bounds.start && end >= bounds.start;
    })
    .sort(
      (a, b) =>
        normalizeDate(b.periodEnd).localeCompare(
          normalizeDate(a.periodEnd),
        ),
    )[0];

  if (crossingPrevious) {
    return {
      periodStart: addDays(
        normalizeDate(crossingPrevious.periodEnd),
        1,
      ),
    };
  }

  const previousSchedule = await findPreviousSchedule(
    bounds.start,
  );

  if (previousSchedule) {
    return {
      periodStart: addDays(
        normalizeDate(previousSchedule.periodEnd),
        1,
      ),
    };
  }

  const defaultWeeks = getCalendarWeeks(month, year);

  if (defaultWeeks.length === 0) {
    throw new Error(
      "Não foi possível identificar as semanas do mês.",
    );
  }

  return {
    periodStart: defaultWeeks[0].startDate,
  };
}

// =====================================================
// GERADOR PRINCIPAL
// =====================================================

export async function generateMonthlySchedule(
  month: number,
  year: number,
) {
  try {
    // 1. VALIDAR MÊS E ANO

    if (
      !Number.isInteger(month) ||
      month < 1 ||
      month > 12 ||
      !Number.isInteger(year) ||
      year < 2000
    ) {
      return {
        success: false,
        errors: ["Informe um mês e um ano válidos."],
        pending: [],
        sundays: [],
        weeks: [],
      };
    }

    // 2. BUSCAR FUNCIONÁRIOS

    const registeredEmployees =
      await employeeRepository.list();

    const activeEmployees = registeredEmployees.filter(
      (employee) => employee.active,
    );

    if (activeEmployees.length === 0) {
      return {
        success: false,
        errors: [
          "Não existem funcionários ativos cadastrados.",
        ],
        pending: [],
        sundays: [],
        weeks: [],
      };
    }

    const staffingSettings =
      await staffingService.listForRules();

    const sundayStaffingRequirement =
      getSundayStaffingRequirement(staffingSettings);

    // 3. DEFINIR PERÍODO

    const resolvedPeriod = await resolveSchedulePeriod(
      month,
      year,
    );

    if (resolvedPeriod.error) {
      return {
        success: false,
        errors: [resolvedPeriod.error],
        pending: [],
        sundays: [],
        weeks: [],
        saved: false,
      };
    }

    const periodStart = resolvedPeriod.periodStart;

    const calendarWeeks = getCalendarWeeks(
      month,
      year,
      periodStart,
    );

    if (calendarWeeks.length === 0) {
      return {
        success: false,
        errors: [
          "Não foi possível montar as semanas do período.",
        ],
        pending: [],
        sundays: [],
        weeks: [],
        saved: false,
      };
    }

    const periodEnd =
      calendarWeeks[calendarWeeks.length - 1].endDate;

    if (periodEnd < periodStart) {
      return {
        success: false,
        errors: [
          "O período calculado possui datas inválidas.",
        ],
        pending: [],
        sundays: [],
        weeks: [],
        saved: false,
      };
    }

    const periodSchedules = await findSchedulesByPeriod(
      periodStart,
      periodEnd,
    );

    const publishedOverlap = periodSchedules.find(
      (schedule) =>
        schedule.status === "PUBLISHED" &&
        normalizeDate(schedule.periodStart) <= periodEnd &&
        normalizeDate(schedule.periodEnd) >= periodStart,
    );

    if (publishedOverlap) {
      return {
        success: false,
        errors: [
          `O período calculado (${periodStart} a ${periodEnd}) sobrepõe uma escala publicada (${normalizeDate(publishedOverlap.periodStart)} a ${normalizeDate(publishedOverlap.periodEnd)}).`,
        ],
        pending: [],
        sundays: [],
        weeks: [],
        saved: false,
      };
    }

    // 4. COBERTURAS

    const activeIds = new Set(
      activeEmployees.map((employee) => employee.id),
    );

    const coverageRelations: MonthlySundayCoverageRelation[] =
      activeEmployees.flatMap((employee) =>
        employee.coveragesGiven
          .filter((coverage) =>
            activeIds.has(coverage.coveredEmployeeId),
          )
          .map((coverage) => ({
            coveringEmployeeId: employee.id,
            coveredEmployeeId: coverage.coveredEmployeeId,
          })),
      );

    const weeklyCoverageRelations: WeeklyOffCoverageRelation[] =
      coverageRelations.map((relation) => ({
        coveringEmployeeId: relation.coveringEmployeeId,
        coveredEmployeeId: relation.coveredEmployeeId,
      }));

    // 5. CARREGAR CALENDÁRIO

    const monthKeys = new Set<string>();

    for (const week of calendarWeeks) {
      monthKeys.add(getMonthKey(week.startDate));
      monthKeys.add(getMonthKey(week.endDate));
      monthKeys.add(getMonthKey(week.sundayDate));
    }

    const calendar = await loadCalendarMonths([...monthKeys]);

    // 6. HISTÓRICO DOMINICAL

    const monthKeysForSundays = new Set(
      calendarWeeks.map((week) =>
        getMonthKey(week.sundayDate),
      ),
    );

    const fixedSundayWork: FixedSundayWork = {};

    for (const key of monthKeysForSundays) {
      const [historyYear, historyMonth] = key
        .split("-")
        .map(Number);

      const bounds = getMonthBounds(
        historyMonth,
        historyYear,
      );

      const history = await findSundayHistory(
        bounds.start,
        bounds.end,
      );

      const fixed = createFixedSundayWork(
        history,
        calendar,
        periodStart,
        resolvedPeriod.existingScheduleId,
      );

      for (const [employeeId, dates] of Object.entries(fixed)) {
        fixedSundayWork[employeeId] ??= {};

        Object.assign(
          fixedSundayWork[employeeId],
          dates,
        );
      }
    }

    const firstSundayDate = calendarWeeks[0].sundayDate;

    let previousSundayWork =
      await getPreviousSundayWork(
        firstSundayDate,
        calendar,
      );

    // 7. FUNCIONÁRIOS PARA REGRAS DOMINICAIS

    const monthlyEmployees = getMonthlySundayEmployees(
      activeEmployees,
      calendar,
      periodStart,
      periodEnd,
    );

    // 8. GERAR DOMINGOS POR MÊS

    const monthlyResults = new Map<
      string,
      MonthlySundayData
    >();

    const orderedSundayMonths = [
      ...monthKeysForSundays,
    ].sort();

    for (const monthKey of orderedSundayMonths) {
      const [currentYear, currentMonth] =
        monthKey.split("-").map(Number);

      /*
       * Considerar somente os domingos que pertencem ao período
       * efetivamente calculado para esta geração.
       *
       * Exemplo:
       * A escala anterior termina em 03/01/2027.
       * A nova escala começa em 04/01/2027.
       *
       * Portanto, 03/01 permanece como histórico e não entra
       * novamente na distribuição dominical de janeiro.
       */
      // Todos os domingos do mês são necessários para determinar
      // se o mês está completamente coberto, inclusive os anteriores
      // ao período atual e os domingos em que a loja ficará fechada.
      const allMonthSundayDates = getMonthSundayDates(
        currentMonth,
        currentYear,
      );

      // A distribuição atual contém somente domingos dentro do período.
      // Domingos anteriores continuam vindo do histórico do banco.
      const sundayDates = allMonthSundayDates.filter(
        (date) =>
          date >= periodStart &&
          date <= periodEnd,
      );

      const monthEvents = calendar.get(monthKey) ?? [];

      const closedSundayDates = new Set(
        monthEvents
          .filter(
            (event) =>
              getCalendarEventType(event) === "ALL_OFF" &&
              getWeekdayFromDateString(
                getCalendarEventDate(event),
              ) === "SUNDAY",
          )
          .map(getCalendarEventDate),
      );

      const openSundayDates = sundayDates.filter(
        (date) => !closedSundayDates.has(date),
      );

      let monthlyAssignments: MonthlySundayAssignment[] = [];
      let monthlyPending: string[] = [];
      let totalPenalty = 0;

      if (openSundayDates.length === 0) {
        monthlyAssignments =
          createEmptyMonthlySundayAssignments(
            monthlyEmployees,
          );
      } else {
        const monthlyResult = generateMonthlySundays(
          monthlyEmployees,
          openSundayDates.length,
          coverageRelations,
          previousSundayWork,
          openSundayDates,
          sundayStaffingRequirement,
          fixedSundayWork,
          allMonthSundayDates,
          [...closedSundayDates],
        );

        if (!monthlyResult.success) {
          // A otimização dominical pode encontrar uma distribuição completa,
          // mas ainda violar uma regra obrigatória (ex.: mínimo de equipe).
          // Nessa situação, preservamos a melhor distribuição encontrada e
          // transformamos as violações em avisos. Falhas sem uma atribuição
          // para todos continuam sendo bloqueantes por segurança.
          if (monthlyResult.assignments.length === monthlyEmployees.length) {
            monthlyAssignments = monthlyResult.assignments;
          } else {
            // Falha estrutural na distribuição mensal: cria uma base segura
            // com domingos de folga para todos, sem inventar disponibilidade.
            // A cobertura dominical será sinalizada como pendência explícita.
            monthlyAssignments = monthlyEmployees.map((employee) => ({
              employeeId: employee.employeeId,
              employeeName: employee.employeeName,
              gender: employee.gender,
              regularSundaySchedule: Array(openSundayDates.length).fill(false),
              coverageSundays: Array(openSundayDates.length).fill(false),
              sundaySchedule: Array(openSundayDates.length).fill(false),
              sundaysWorked: 0,
              sundaysOff: openSundayDates.length,
            }));
          }

          monthlyPending = [
            ...monthlyResult.pending,
            ...monthlyResult.errors.map((error) => `Regra dominical não cumprida: ${error}`),
            ...(monthlyResult.assignments.length !== monthlyEmployees.length
              ? [`${monthKey}: não foi possível calcular a distribuição dominical completa. Todos foram deixados de folga aos domingos para evitar atribuições inventadas; ajuste a escala manualmente.`]
              : []),
          ];
          totalPenalty = monthlyResult.totalPenalty;
        } else {
          monthlyAssignments = monthlyResult.assignments;
          monthlyPending = monthlyResult.pending;
          totalPenalty = monthlyResult.totalPenalty;
        }

        previousSundayWork = createPreviousSundayWork(
          monthlyAssignments,
          openSundayDates.length - 1,
        );
      }

      const expandedAssignments =
        expandMonthlySundayAssignments(
          monthlyAssignments,
          sundayDates,
          openSundayDates,
        );

      monthlyResults.set(monthKey, {
        month: currentMonth,
        year: currentYear,
        sundayDates,
        openSundayDates,
        assignments: expandedAssignments,
        pending: monthlyPending,
        totalPenalty,
      });
    }

    // 9. GERAR SEMANAS

    const weeks: any[] = [];

    for (const calendarWeek of calendarWeeks) {
      const sundayDate = calendarWeek.sundayDate;
      const monthKey = getMonthKey(sundayDate);

      const monthly = monthlyResults.get(monthKey);

      if (!monthly) {
        weeks.push({
          sunday: sundayDate,
          weekStart: calendarWeek.startDate,
          weekEnd: calendarWeek.endDate,
          success: false,
          assignments: [],
          shiftAssignments: [],
          employeeSchedules: [],
          errors: [
            "Distribuição dominical não encontrada.",
          ],
          pending: [],
        });

        continue;
      }

      const sundayIndex =
        monthly.sundayDates.indexOf(sundayDate);

      if (sundayIndex < 0) {
        weeks.push({
          sunday: sundayDate,
          weekStart: calendarWeek.startDate,
          weekEnd: calendarWeek.endDate,
          success: false,
          assignments: [],
          shiftAssignments: [],
          employeeSchedules: [],
          errors: [
            "Domingo não encontrado na distribuição mensal.",
          ],
          pending: [],
        });

        continue;
      }

      const weekEvents = getEventsForWeek(
        calendar,
        calendarWeek.startDate,
        calendarWeek.endDate,
      );

      const weekCalendar = getWeekCalendarData(weekEvents);

      // 9.1. FOLGAS

      const weeklyEmployees: WeeklyOffEmployee[] =
        activeEmployees.map((employee) => {
          const sundayAssignment = monthly.assignments.find(
            (item) => item.employeeId === employee.id,
          );

          const dateRules = getEmployeeDateRulesForWeek(
            employee,
            calendarWeek.startDate,
            calendarWeek.endDate,
            weekCalendar.noOffEvents,
          );

          // A data final individual é o último dia em que o funcionário
          // pode trabalhar. Ela não deve ser convertida em folga pelo gerador.
          const scheduleUntil = (employee as typeof employee & { scheduleUntil?: Date | null }).scheduleUntil;
          const finalWorkDate = scheduleUntil
            ? normalizeDate(scheduleUntil)
            : null;
          const cannotOffDays = [...dateRules.cannotOffDays];
          if (
            finalWorkDate &&
            finalWorkDate >= calendarWeek.startDate &&
            finalWorkDate <= calendarWeek.endDate
          ) {
            const finalWorkWeekday = getWeekdayFromDateString(finalWorkDate);
            if (!cannotOffDays.includes(finalWorkWeekday)) {
              cannotOffDays.push(finalWorkWeekday);
            }
          }

          return {
            employeeId: employee.id,
            employeeName: employee.name,
            gender:
              employee.gender === "MAN" ||
              employee.gender === "WOMAN"
                ? employee.gender
                : null,
            workRegime: employee.workRegime,
            role: employee.role as StaffingRole,

            // Felipe da Loja 3 representa cobertura dupla:
            // abertura e fechamento, sem duplicar o funcionário.
            coversBothPeriods: isFelipeLoja3(employee),

            daysNotOff: employee.daysNotOff as Weekday[],
            fixedDayOff:
              employee.fixedDayOff as Weekday | null,
            preferredDayOff:
              employee.preferredDayOff as Weekday | null,
            worksThisSunday:
              !weekCalendar.sundayClosed &&
              (
                sundayAssignment?.sundaySchedule[sundayIndex] ??
                false
              ),
            cannotHaveDayOffWith:
              employee.conflictsInitiated?.map(
                (conflict) => conflict.conflictingEmployeeId,
              ) ?? [],
            mustOffDays: dateRules.mustOffDays,
            cannotOffDays,
          };
        });

      const weeklyResult = generateWeeklyDaysOff(
        weeklyEmployees,
        weeklyCoverageRelations,
        {
          closedDays: weekCalendar.closedDays,
          additionalDaysOff: undefined,
          sundayClosed: weekCalendar.sundayClosed,

          staffingRequirements: [
            ...(["CASHIER", "OPERATIONAL"] as const).flatMap((role) =>
              [...new Set(
                staffingSettings
                  .filter((setting) =>
                    (setting.period === "OPENING" ||
                      setting.period === "CLOSING") &&
                    setting.dayOfWeek !== "SUNDAY",
                  )
                  .map((setting) => setting.dayOfWeek),
              )].map((day) => ({
                day,
                role,

                // Mantém a soma integral dos mínimos de abertura
                // e fechamento. O gerador de folgas considera
                // Felipe como duas unidades de cobertura quando
                // ele está trabalhando.
                minimum: staffingSettings
                  .filter((setting) =>
                    setting.dayOfWeek === day &&
                    (setting.period === "OPENING" ||
                      setting.period === "CLOSING"),
                  )
                  .reduce(
                    (total, setting) =>
                      total + (role === "CASHIER"
                        ? setting.minimumCashiers
                        : setting.minimumOperational),
                    0,
                  ),
              })),
            ),
          ],
        },
      );

      if (!weeklyResult.success) {
        weeks.push({
          sunday: sundayDate,
          weekStart: calendarWeek.startDate,
          weekEnd: calendarWeek.endDate,
          sundayMonth: monthly.month,
          sundayYear: monthly.year,
          sundayIndex,
          success: false,
          assignments: [],
          shiftAssignments: [],
          employeeSchedules: [],
          errors: weeklyResult.errors,
          pending: weeklyResult.pending ?? [],
          calendar: {
            closedDays: weekCalendar.closedDays,
            sundayClosed: weekCalendar.sundayClosed,
            events: weekCalendar.events,
          },
        });

        continue;
      }

      // 9.2. TURNOS

      const shiftEmployees: ShiftAssignmentEmployee[] =
        activeEmployees.map((employee) => {
          const offAssignment = weeklyResult.assignments.find(
            (item) => item.employeeId === employee.id,
          );

          return {
            employeeId: employee.id,
            employeeName: employee.name,
            gender:
              employee.gender === "MAN" ||
              employee.gender === "WOMAN"
                ? employee.gender
                : null,
            role: employee.role as StaffingRole,
            shiftPreference: employee.shiftPreference,
            daysOff: offAssignment?.daysOff ?? [],

            // Quando existe cobertura cadastrada, o substituto assume
            // a abertura nos dias em que o funcionário coberto folga.
            // Sem relação de cobertura, a preferência habitual permanece.
            mustOpenDays: weeklyCoverageRelations
              .filter((relation) => relation.coveringEmployeeId === employee.id)
              .flatMap((relation) => {
                const coveredOff = weeklyResult.assignments.find(
                  (item) => item.employeeId === relation.coveredEmployeeId,
                );
                return coveredOff?.daysOff ?? [];
              }),

            // O gerador de turnos precisa saber que Felipe
            // atende aos dois períodos no mesmo dia.
            coversBothPeriods: isFelipeLoja3(employee),
          };
        });

      const shiftResult = generateWeeklyShiftAssignments(
        shiftEmployees,
        staffingSettings,
        weekCalendar.closedDays,
      );

      // 9.3. HORÁRIOS

      const holidaySettings = getHolidaySettingsForWeek(
        weekCalendar.holidayEvents,
      );

      const hasCalendarException =
        weekCalendar.holidayEvents.length > 0 ||
        weekCalendar.allOffEvents.length > 0;

      const employeeSchedules: EmployeeShiftScheduleResult[] =
        activeEmployees.map((employee) => {
          const sundayAssignment = monthly.assignments.find(
            (item) => item.employeeId === employee.id,
          );

          const worksSunday =
            !weekCalendar.sundayClosed &&
            (
              sundayAssignment?.sundaySchedule[sundayIndex] ??
              false
            );

          const weekdayShifts = shiftResult.assignments
            .filter(
              (item) => item.employeeId === employee.id,
            )
            .map((item) => ({
              day: item.day as Exclude<Weekday, "SUNDAY">,
              shift: item.shift,
            }));

          return generateEmployeeShiftSchedule(
            {
              employeeId: employee.id,
              employeeName: employee.name,
              workRegime: employee.workRegime,
              worksSunday,
              shiftPreference: employee.shiftPreference,
              weekdayShifts,
              lunchBreakMinutes:
                employee.lunchBreakMinutes === 60 ? 60 : 90,
            },
            {
              closedDays: weekCalendar.closedDays,
              holidays: holidaySettings,
              hasCalendarException,
            },
          );
        });

      // 9.4. VALIDAÇÃO DOMINICAL

      const sundayPending = validateSundayStaffing(
        activeEmployees,
        monthly.assignments,
        sundayIndex,
        staffingSettings,
        weekCalendar.sundayClosed,
      );

      // 9.5. CONSOLIDAR ERROS E PENDÊNCIAS

      const scheduleErrors = employeeSchedules.flatMap(
        (schedule) => schedule.errors,
      );

      // Validação rígida da cobertura mínima por dia e período.
      // Dias ALL_OFF são excluídos porque a loja não funciona.
      //
      // Felipe continua sendo uma única atribuição, mas sua
      // propriedade coversBothPeriods permite que a validação
      // o considere na abertura e no fechamento.

      const staffingAssignments: DailyStaffingAssignment[] = [
        ...shiftResult.assignments.map((item) => ({
          employeeId: item.employeeId,
          employeeName: item.employeeName,
          role: item.role,
          day: item.day,
          shift: item.shift,
          isOff: false,
          coversBothPeriods:
            item.coversBothPeriods ?? false,
        })),

        ...activeEmployees.flatMap((employee) => {
          const sundayAssignment = monthly.assignments.find(
            (item) => item.employeeId === employee.id,
          );

          const worksSunday =
            !weekCalendar.sundayClosed &&
            (sundayAssignment?.sundaySchedule[sundayIndex] ?? false);

          return worksSunday
            ? [{
                employeeId: employee.id,
                employeeName: employee.name,
                role: employee.role as StaffingRole,
                day: "SUNDAY" as const,
                shift: "SUNDAY" as const,
                isOff: false,
                coversBothPeriods: false,
              }]
            : [];
        }),
      ];

      const activeStaffingSettings = staffingSettings.filter(
        (setting) =>
          !weekCalendar.closedDays.includes(setting.dayOfWeek),
      );

      const staffingErrors = validateDailyStaffing(
        staffingAssignments,
        activeStaffingSettings,
      )
        .filter((result) => !result.valid)
        .map((result) => result.message);

      const weekErrors = [
        ...shiftResult.errors.map(
          (error) => `${error.day}: ${error.message}`,
        ),
        ...scheduleErrors,
        ...staffingErrors,
      ];

      const weekPending = uniqueMessages([
        ...(weeklyResult.pending ?? []),
        ...(shiftResult.pending ?? []).map(
          (item) => `${item.day}: ${item.message}`,
        ),
        ...employeeSchedules.flatMap(
          (schedule) => schedule.pending ?? [],
        ),
        ...sundayPending,
      ]);

      const weekSuccess =
        weeklyResult.success &&
        shiftResult.success &&
        weekErrors.length === 0 &&
        employeeSchedules.every(
          (item) => item.success,
        );

      weeks.push({
        sunday: sundayDate,
        weekStart: calendarWeek.startDate,
        weekEnd: calendarWeek.endDate,
        sundayMonth: monthly.month,
        sundayYear: monthly.year,
        sundayIndex,
        success: weekSuccess,
        assignments: weeklyResult.assignments,
        shiftAssignments: shiftResult.assignments,
        employeeSchedules,
        monthlyAssignments: monthly.assignments,
        errors: weekErrors,
        pending: weekPending,
        calendar: {
          closedDays: weekCalendar.closedDays,
          additionalDaysOff:
            weekCalendar.additionalDaysOff,
          sundayClosed: weekCalendar.sundayClosed,
          events: weekCalendar.events,
          holidays: weekCalendar.holidayEvents,
        },
      });
    }

    // 9.10. LIMITES INDIVIDUAIS DE DATA FINAL

    // scheduleUntil é inclusivo: o funcionário pode trabalhar nessa data,
    // mas não recebe atribuições posteriores. As atribuições posteriores
    // ficam registradas como folga no snapshot para manter a grade completa.
    for (const employee of activeEmployees) {
      const scheduleUntil = (employee as typeof employee & { scheduleUntil?: Date | null }).scheduleUntil;
      if (!scheduleUntil) continue;
      const endDate = normalizeDate(scheduleUntil);
      if (endDate >= periodEnd) continue;

      for (const monthly of monthlyResults.values()) {
        const sundayAssignment = monthly.assignments.find(
          (item) => item.employeeId === employee.id,
        );
        if (!sundayAssignment) continue;

        monthly.sundayDates.forEach((date, index) => {
          if (date > endDate) {
            sundayAssignment.regularSundaySchedule[index] = false;
            sundayAssignment.coverageSundays[index] = false;
            sundayAssignment.sundaySchedule[index] = false;
          }
        });
        sundayAssignment.sundaysWorked = sundayAssignment.sundaySchedule.filter(Boolean).length;
        sundayAssignment.sundaysOff = sundayAssignment.sundaySchedule.length - sundayAssignment.sundaysWorked;
        monthly.pending.push(
          `${employee.name}: não será escalado após ${endDate} (data final individual cadastrada).`,
        );
      }

      for (const week of weeks) {
        const employeeSchedule = (week.employeeSchedules ?? []).find(
          (item: any) => item.employeeId === employee.id,
        );
        const weeklyAssignment = (week.assignments ?? []).find(
          (item: any) => item.employeeId === employee.id,
        );
        if (!employeeSchedule || !weeklyAssignment) continue;

        const dateForDay = (day: Weekday) => {
          if (day === "SUNDAY") return week.sunday;
          const dayIndex: Record<Exclude<Weekday, "SUNDAY">, number> = {
            MONDAY: 0, TUESDAY: 1, WEDNESDAY: 2, THURSDAY: 3,
            FRIDAY: 4, SATURDAY: 5,
          };
          return addDays(week.weekStart, dayIndex[day as Exclude<Weekday, "SUNDAY">]);
        };

        const daysOutside = ([
          "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY",
          "FRIDAY", "SATURDAY", "SUNDAY",
        ] as Weekday[]).filter((day) => dateForDay(day) > endDate);

        weeklyAssignment.daysOff = [...new Set([
          ...(weeklyAssignment.daysOff ?? []),
          ...daysOutside,
        ])];

        week.shiftAssignments = (week.shiftAssignments ?? []).filter(
          (item: any) => item.employeeId !== employee.id || dateForDay(item.day) <= endDate,
        );

        employeeSchedule.dailyShifts = (employeeSchedule.dailyShifts ?? []).filter(
          (item: any) => dateForDay(item.day) <= endDate,
        );
        employeeSchedule.actualWeeklyMinutes = employeeSchedule.dailyShifts.reduce(
          (total: number, item: any) => total + (item.workedMinutes ?? 0),
          0,
        );
        // Ajusta a meta somente na semana em que a data final ocorre e nas
        // semanas inteiramente posteriores. Sem isso, semanas completas
        // anteriores perderiam indevidamente a validação normal de jornada.
        if (endDate < normalizeDate(week.weekEnd)) {
          employeeSchedule.expectedWeeklyMinutes = employeeSchedule.actualWeeklyMinutes;
          employeeSchedule.differenceMinutes = 0;
          employeeSchedule.errors = (employeeSchedule.errors ?? []).filter(
            (message: string) => !/42h|carga horária|jornada semanal|horas trabalhadas/i.test(message),
          );
          week.errors = (week.errors ?? []).filter(
            (message: string) => !(String(message).startsWith(`${employee.name}:`) && /42h|carga horária|jornada semanal|horas trabalhadas/i.test(String(message))),
          );
          employeeSchedule.success = employeeSchedule.errors.length === 0;
        }
        employeeSchedule.pending = [...new Set([
          ...(employeeSchedule.pending ?? []),
          `${employee.name}: escala limitada até ${endDate}.`,
        ])];

        if (daysOutside.length > 0) {
          week.pending = [...new Set([
            ...(week.pending ?? []),
            `${employee.name}: não receberá turnos após ${endDate}.`,
          ])];
        }

        const monthlyForWeek = monthlyResults.get(getMonthKey(week.sunday));
        if (monthlyForWeek) {
          week.monthlyAssignments = monthlyForWeek.assignments;
        }
      }
    }

    // Revalida cobertura uma única vez depois de aplicar todas as datas finais,
    // para que funcionários encerrados não continuem contando nos mínimos.
    for (const week of weeks) {
      const weeklyStaffingAssignments: DailyStaffingAssignment[] = [
        ...(week.shiftAssignments ?? []).map((item: any) => ({
          employeeId: item.employeeId,
          employeeName: item.employeeName,
          role: item.role as StaffingRole,
          day: item.day as Weekday,
          shift: item.shift as "OPENING" | "CLOSING",
          isOff: false,
          coversBothPeriods: item.coversBothPeriods ?? false,
        })),
        ...activeEmployees.flatMap((employee) => {
          const monthlyForWeek = monthlyResults.get(getMonthKey(week.sunday));
          const sunday = monthlyForWeek?.assignments.find(
            (item) => item.employeeId === employee.id,
          );
          const sundayIndex = monthlyForWeek?.sundayDates.indexOf(week.sunday) ?? -1;
          const works = sundayIndex >= 0 && (sunday?.sundaySchedule[sundayIndex] ?? false);
          return works
            ? [{
                employeeId: employee.id,
                employeeName: employee.name,
                role: employee.role as StaffingRole,
                day: "SUNDAY" as const,
                shift: "SUNDAY" as const,
                isOff: false,
                coversBothPeriods: false,
              }]
            : [];
        }),
      ];
      const postEndDateStaffingIssues = validateDailyStaffing(
        weeklyStaffingAssignments,
        staffingSettings.filter((setting) =>
          !(week.calendar?.closedDays ?? []).includes(setting.dayOfWeek),
        ),
      ).filter((item) => !item.valid).map((item) => item.message);
      week.pending = [...new Set([
        ...(week.pending ?? []),
        ...postEndDateStaffingIssues,
      ])];
    }

    // 10. RESULTADO E PENDÊNCIAS

    const weeklyErrors = weeks.flatMap((week) =>
      week.errors.map(
        (error: string) =>
          `${week.weekStart} a ${week.weekEnd}: ${error}`,
      ),
    );

    const weeklyPending = weeks.flatMap((week) =>
      week.pending.map(
        (item: string) =>
          `${week.weekStart} a ${week.weekEnd}: ${item}`,
      ),
    );

    const monthlyPending = [
      ...monthlyResults.entries(),
    ].flatMap(([key, value]) =>
      value.pending.map((item) => `${key}: ${item}`),
    );

    const allPending = uniqueMessages([
      ...monthlyPending,
      ...weeklyPending,
    ]);

    const selectedMonthKey =
      `${year}-${String(month).padStart(2, "0")}`;

    const selectedMonth = monthlyResults.get(
      selectedMonthKey,
    );

    if (!selectedMonth) {
      return {
        success: false,
        errors: [
          "Distribuição do mês selecionado não encontrada.",
        ],
        pending: allPending,
        sundays: [],
        weeks,
        saved: false,
      };
    }

    // 10.1. CONSOLIDAR TODOS OS DOMINGOS DO PERÍODO

    const periodSundayDates = [
      ...new Set(
        calendarWeeks.map((week) => week.sundayDate),
      ),
    ].sort();

    const closedSundayDates = getClosedSundayDates(calendar);

    const periodSundayAssignments =
      buildPeriodSundayAssignments(
        periodSundayDates,
        monthlyResults,
        monthlyEmployees,
        closedSundayDates,
      );

    // 11. BLOQUEAR APENAS RESULTADOS ESTRUTURALMENTE INCOMPLETOS

    // Violações de regras operacionais não impedem salvar a melhor escala
    // possível: elas são exibidas no resultado e persistidas como pendências.
    // Só bloqueamos quando faltam atribuições/horários para algum funcionário.
    const incompleteWeeks = weeks.filter((week) =>
      (week.assignments?.length ?? 0) !== activeEmployees.length ||
      (week.employeeSchedules?.length ?? 0) !== activeEmployees.length
    );

    if (incompleteWeeks.length > 0) {
      return {
        success: false,
        month,
        year,
        periodStart,
        periodEnd,
        sundayDates: periodSundayDates,
        sundays: periodSundayAssignments,
        monthlySundays: [...monthlyResults.values()],
        weeks,
        errors: [
          ...weeklyErrors,
          `Não foi possível gerar atribuições completas para ${incompleteWeeks.length} semana(s). A escala não foi salva para evitar dados incompletos.`,
        ],
        pending: allPending,
        saved: false,
      };
    }

    // 12. MONTAR ATRIBUIÇÕES DIÁRIAS

    const assignments = buildScheduleAssignments(
      activeEmployees,
      weeks,
    );

    const expectedAssignmentCount =
      activeEmployees.length *
      calendarWeeks.length *
      7;

    if (assignments.length !== expectedAssignmentCount) {
      return {
        success: false,
        month,
        year,
        periodStart,
        periodEnd,
        sundayDates: periodSundayDates,
        sundays: periodSundayAssignments,
        monthlySundays: [...monthlyResults.values()],
        errors: [
          `Quantidade de atribuições incompleta. Esperado: ${expectedAssignmentCount}; gerado: ${assignments.length}.`,
        ],
        pending: allPending,
        weeks,
        saved: false,
      };
    }

    // 13. SNAPSHOT ORIGINAL

    const generationSnapshot = {
      version: 2,
      month,
      year,
      periodStart,
      periodEnd,
      generatedAt: new Date().toISOString(),

      calendar: {
        events: [...calendar.values()]
          .flat()
          .map((event) => ({
            date: formatDate(event.date),
            type: event.type,
            openingMinute: event.openingMinute,
            closingMinute: event.closingMinute,
            additionalDaysOff: event.additionalDaysOff,
          })),
      },

      monthlySundays: [...monthlyResults.values()],
      sundayDates: periodSundayDates,
      sundays: periodSundayAssignments,
      weeks,
      errors: weeklyErrors,
      pending: uniqueMessages([...allPending, ...weeklyErrors]),
    };

    // 14. SALVAR NO BANCO

    const expiresAt = new Date(
      Date.UTC(year, month + 1, 1, 3, 0, 0),
    );

    const savedSchedule = await createSchedule({
      periodStart,
      periodEnd,
      expiresAt,
      status: "GENERATED",

      generationSnapshot:
        generationSnapshot as unknown as Prisma.InputJsonValue,

      assignments,

      pendings: uniqueMessages([...allPending, ...weeklyErrors]).map((message) => ({
        code: weeklyErrors.includes(message) ? "GENERATION_RULE_VIOLATION" : "GENERATION_PENDING",
        message,
      })),
    });

    // 15. RETORNAR RESULTADO

    return {
      success: true,
      saved: true,
      scheduleId: savedSchedule.id,
      version: savedSchedule.version,
      status: savedSchedule.status,
      month,
      year,
      periodStart,
      periodEnd,

      sundayDates: periodSundayDates,
      sundays: periodSundayAssignments,

      monthlySundays: [...monthlyResults.values()],

      weeks,
      errors: weeklyErrors,
      pending: uniqueMessages([...allPending, ...weeklyErrors]),
    };
  } catch (error) {
    console.error(
      "[SCHEDULE GENERATOR] Erro ao gerar/salvar escala:",
      error,
    );

    return {
      success: false,
      saved: false,
      errors: [
        error instanceof Error
          ? error.message
          : "Erro desconhecido ao gerar a escala.",
      ],
      pending: [],
      sundays: [],
      weeks: [],
    };
  }
}
