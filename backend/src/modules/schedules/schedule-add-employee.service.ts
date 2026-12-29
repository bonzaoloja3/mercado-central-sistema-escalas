import { employeeRepository } from "../employees/employee.repository.js";
import { staffingService } from "../settings/staffing.service.js";
import { findScheduleForEditing, saveScheduleEdits } from "./schedule-edit.repository.js";
import { generateMonthlySundays, type MonthlySundayAssignment } from "../../rules-engine/sundays/monthly-sundays.generator.js";
import { generateWeeklyDaysOff, type WeeklyOffEmployee } from "../../rules-engine/days-off/weekly-days-off.generator.js";
import { generateEmployeeShiftSchedule } from "../../rules-engine/shifts/shift-schedule.generator.js";
import type { Weekday } from "../../rules-engine/days-off/weekly-days-off.rules.js";

const WEEKDAYS: Weekday[] = [
  "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY",
];

type Shift = "OPENING" | "CLOSING" | "SUNDAY";

function dateKey(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Data inválida.");
  return date.toISOString().slice(0, 10);
}

function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Data inválida. Use AAAA-MM-DD.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("Data inválida.");
  return date;
}

function addDays(value: string, amount: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function weekdayOf(value: string): Weekday {
  const index = parseDate(value).getUTCDay();
  return ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"][index] as Weekday;
}

function minutes(value: string): number {
  const [hours, mins] = value.split(":").map(Number);
  return hours * 60 + mins;
}

function getShiftForDate(
  employee: any,
  date: string,
  existing: any[],
  staffing: any[],
): "OPENING" | "CLOSING" {
  if (employee.shiftPreference === "OPENING" || employee.shiftPreference === "CLOSING") {
    return employee.shiftPreference;
  }

  const day = weekdayOf(date);
  const deficits = { OPENING: 0, CLOSING: 0 };
  for (const period of ["OPENING", "CLOSING"] as const) {
    const setting = staffing.find((item) => item.dayOfWeek === day && item.period === period);
    if (!setting) continue;
    const assigned = existing.filter((item) =>
      dateKey(item.date) === date && item.isWorking && item.shift === period,
    );
    const cashiers = assigned.filter((item) => item.employee?.role === "CASHIER" || item.employee?.role === "BOTH").length;
    const operational = assigned.filter((item) => item.employee?.role === "OPERATIONAL" || item.employee?.role === "BOTH").length;
    const cashierNeed = employee.role === "CASHIER" || employee.role === "BOTH"
      ? Math.max(0, setting.minimumCashiers - cashiers) : 0;
    const operationalNeed = employee.role === "OPERATIONAL" || employee.role === "BOTH"
      ? Math.max(0, setting.minimumOperational - operational) : 0;
    deficits[period] = cashierNeed + operationalNeed;
  }
  return deficits.CLOSING > deficits.OPENING ? "CLOSING" : "OPENING";
}

function buildMonthlyAssignment(
  employee: any,
  monthly: any,
): { assignment: MonthlySundayAssignment; warnings: string[] } {
  const allDates: string[] = monthly.sundayDates ?? [];
  const openDates: string[] = monthly.openSundayDates ?? allDates;
  if (!allDates.length || !openDates.length || !employee.worksSunday || !employee.gender) {
    return {
      assignment: {
        employeeId: employee.id,
        employeeName: employee.name,
        gender: employee.gender ?? null,
        regularSundaySchedule: allDates.map(() => false),
        coverageSundays: allDates.map(() => false),
        sundaySchedule: allDates.map(() => false),
        sundaysWorked: 0,
        sundaysOff: allDates.length,
      },
      warnings: employee.worksSunday && !employee.gender
        ? [`${employee.name}: gênero não informado; foi deixado de folga aos domingos até o cadastro ser corrigido.`]
        : [],
    };
  }

  const result = generateMonthlySundays(
    [{
      employeeId: employee.id,
      employeeName: employee.name,
      gender: employee.gender,
      worksSunday: employee.worksSunday,
      role: employee.role,
      dateOffRules: employee.dateOffRules ?? [],
    }],
    openDates.length,
    [],
    {},
    openDates,
    { minimumCashiers: 0, minimumOperational: 0 },
  );
  const generated = result.assignments[0];
  const openIndex = new Map(openDates.map((date, index) => [date, index]));
  const regular = allDates.map((date) => {
    const index = openIndex.get(date);
    return index === undefined ? false : generated?.regularSundaySchedule[index] ?? false;
  });
  const coverage = allDates.map((date) => {
    const index = openIndex.get(date);
    return index === undefined ? false : generated?.coverageSundays[index] ?? false;
  });
  const actual = allDates.map((date) => {
    const index = openIndex.get(date);
    return index === undefined ? false : generated?.sundaySchedule[index] ?? false;
  });
  return {
    assignment: {
      employeeId: employee.id,
      employeeName: employee.name,
      gender: employee.gender ?? null,
      regularSundaySchedule: regular,
      coverageSundays: coverage,
      sundaySchedule: actual,
      sundaysWorked: actual.filter(Boolean).length,
      sundaysOff: actual.filter((value) => !value).length,
    },
    warnings: [
      ...(result.success ? [] : result.errors.map((message) => `${employee.name}: ${message}`)),
      ...result.pending.map((message) => `${employee.name}: ${message}`),
    ],
  };
}

export async function addEmployeeToSchedule(input: {
  scheduleId: string;
  employeeId: string;
  startDate: string;
}) {
  const schedule = await findScheduleForEditing(input.scheduleId);
  const startDate = dateKey(parseDate(input.startDate));
  const periodStart = dateKey(schedule.periodStart);
  const periodEnd = dateKey(schedule.periodEnd);
  if (startDate < periodStart || startDate > periodEnd) {
    throw new Error("A data de entrada deve estar dentro do período da escala.");
  }

  const employees = await employeeRepository.list();
  const employee = employees.find((item) => item.id === input.employeeId);
  if (!employee || !employee.active) throw new Error("Funcionário ativo não encontrado.");
  const scheduleUntil = (employee as typeof employee & { scheduleUntil?: Date | null }).scheduleUntil;
  const employeeEndDate = scheduleUntil ? dateKey(scheduleUntil) : periodEnd;
  const effectiveEndDate = employeeEndDate < periodEnd ? employeeEndDate : periodEnd;
  if (startDate > effectiveEndDate) throw new Error("A data de entrada é posterior à data final cadastrada para este funcionário.");
  if (schedule.assignments.some((item: any) => item.employeeId === employee.id)) {
    throw new Error("Este funcionário já está incluído nesta escala.");
  }

  const snapshot = JSON.parse(JSON.stringify(schedule.generationSnapshot)) as any;
  const staffing = await staffingService.listForRules();
  const monthlyByKey = new Map<string, any>();
  const monthlyPending: string[] = [];

  for (const monthly of snapshot.monthlySundays ?? []) {
    const monthlyResult = buildMonthlyAssignment(employee, monthly);
    const assignment = monthlyResult.assignment;
    (monthly.sundayDates ?? []).forEach((date: string, index: number) => {
      if (date < startDate || date > effectiveEndDate) {
        assignment.regularSundaySchedule[index] = false;
        assignment.coverageSundays[index] = false;
        assignment.sundaySchedule[index] = false;
      }
    });
    assignment.sundaysWorked = assignment.sundaySchedule.filter(Boolean).length;
    assignment.sundaysOff = assignment.sundaySchedule.length - assignment.sundaysWorked;
    monthly.assignments = [...(monthly.assignments ?? []), assignment];
    monthlyByKey.set(`${monthly.year}-${String(monthly.month).padStart(2, "0")}`, assignment);
    monthlyPending.push(...monthlyResult.warnings);
    monthly.pending = [...new Set([...(monthly.pending ?? []), ...monthlyResult.warnings])];
  }

  const assignmentRows: any[] = [];
  const affectedDates: string[] = [];
  const pendingMessages = [...monthlyPending];

  for (const week of snapshot.weeks ?? []) {
    const weekStart = dateKey(week.weekStart);
    const weekEnd = dateKey(week.weekEnd);
    if (weekEnd < startDate) {
      week.assignments = [...(week.assignments ?? []), {
        employeeId: employee.id,
        employeeName: employee.name,
        daysOff: [...WEEKDAYS],
        preferenceMet: null,
      }];
      week.employeeSchedules = [...(week.employeeSchedules ?? []), {
        success: true,
        employeeId: employee.id,
        employeeName: employee.name,
        expectedWeeklyMinutes: 0,
        actualWeeklyMinutes: 0,
        differenceMinutes: 0,
        dailyShifts: [],
        errors: [],
        pending: [`${employee.name}: entrada na escala em ${startDate}.`],
      }];
      continue;
    }
    if (weekStart > effectiveEndDate) {
      week.assignments = [...(week.assignments ?? []), {
        employeeId: employee.id,
        employeeName: employee.name,
        daysOff: [...WEEKDAYS],
        preferenceMet: null,
      }];
      week.employeeSchedules = [...(week.employeeSchedules ?? []), {
        success: true,
        employeeId: employee.id,
        employeeName: employee.name,
        expectedWeeklyMinutes: 0,
        actualWeeklyMinutes: 0,
        differenceMinutes: 0,
        dailyShifts: [],
        errors: [],
        pending: [`${employee.name}: data final na escala em ${effectiveEndDate}.`],
      }];
      continue;
    }

    const monthly = monthlyByKey.get(week.sunday.slice(0, 7));
    const monthlySource = (snapshot.monthlySundays ?? []).find((item: any) =>
      `${item.year}-${String(item.month).padStart(2, "0")}` === week.sunday.slice(0, 7),
    );
    const sundayIndex = monthlySource?.sundayDates?.indexOf(week.sunday) ?? -1;
    const worksSunday = sundayIndex >= 0 && (monthly?.sundaySchedule?.[sundayIndex] ?? false);
    const closedDays: Weekday[] = week.calendar?.closedDays ?? [];
    const sundayClosed = week.calendar?.sundayClosed === true || closedDays.includes("SUNDAY");

    const rules = employee.dateOffRules ?? [];
    const rulesInWeek = rules.filter((rule: any) => {
      const date = dateKey(rule.date);
      return date >= weekStart && date <= weekEnd;
    });
    const relatedEmployeeIds = new Set<string>([
      ...(employee.conflictsInitiated ?? []).map((item: any) => item.conflictingEmployeeId),
      ...(employee.conflictsReceived ?? []).map((item: any) => item.employeeId),
      ...(employee.coveragesGiven ?? []).map((item: any) => item.coveredEmployeeId),
      ...(employee.coveragesReceived ?? []).map((item: any) => item.coveringEmployeeId),
    ]);
    const weekDateSet = new Set(Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)));
    const relatedDaysOff = schedule.assignments
      .filter((item: any) => relatedEmployeeIds.has(item.employeeId) && weekDateSet.has(dateKey(item.date)) && !item.isWorking)
      .map((item: any) => weekdayOf(dateKey(item.date)));
    const weeklyEmployee: WeeklyOffEmployee = {
      employeeId: employee.id,
      employeeName: employee.name,
      gender: employee.gender ?? null,
      workRegime: employee.workRegime,
      role: employee.role,
      daysNotOff: [...new Set([...(employee.daysNotOff ?? []), ...relatedDaysOff])],
      fixedDayOff: employee.fixedDayOff ?? null,
      preferredDayOff: employee.preferredDayOff ?? null,
      worksThisSunday: worksSunday && !sundayClosed,
      cannotHaveDayOffWith: [],
      mustOffDays: rulesInWeek.filter((rule: any) => rule.type === "MUST_OFF").map((rule: any) => weekdayOf(dateKey(rule.date))),
      cannotOffDays: rulesInWeek.filter((rule: any) => rule.type === "CANNOT_OFF").map((rule: any) => weekdayOf(dateKey(rule.date))),
    };
    const offResult = generateWeeklyDaysOff([weeklyEmployee], [], {
      closedDays,
      sundayClosed,
    });
    const daysOff = offResult.assignments[0]?.daysOff ?? [];
    const weekWarnings = [
      ...(!offResult.success ? (offResult.errors ?? []) : []),
      ...(offResult.pending ?? []),
    ];
    pendingMessages.push(...weekWarnings);

    const weekdayShifts: Array<{ day: Exclude<Weekday, "SUNDAY">; shift: "OPENING" | "CLOSING" }> = [];
    for (const day of WEEKDAYS.filter((item) => item !== "SUNDAY") as Exclude<Weekday, "SUNDAY">[]) {
      const date = addDays(weekStart, WEEKDAYS.indexOf(day));
      if (date < startDate || date > effectiveEndDate || closedDays.includes(day) || daysOff.includes(day)) continue;
      weekdayShifts.push({ day, shift: getShiftForDate(employee, date, schedule.assignments, staffing) });
    }

    const generated = generateEmployeeShiftSchedule({
      employeeId: employee.id,
      employeeName: employee.name,
      workRegime: employee.workRegime,
      worksSunday: worksSunday && !sundayClosed && week.sunday >= startDate,
      shiftPreference: employee.shiftPreference,
      weekdayShifts,
      lunchBreakMinutes: employee.lunchBreakMinutes === 60 ? 60 : 90,
    });
    const dailyShifts = generated.dailyShifts.filter((daily) => {
      const date = daily.day === "SUNDAY" ? week.sunday : addDays(weekStart, WEEKDAYS.indexOf(daily.day));
      return date >= startDate && date <= effectiveEndDate;
    });

    const daysBeforeStart = WEEKDAYS.filter((day) => {
      const date = day === "SUNDAY" ? week.sunday : addDays(weekStart, WEEKDAYS.indexOf(day));
      return date < startDate || date > effectiveEndDate;
    });
    week.assignments = [...(week.assignments ?? []), {
      employeeId: employee.id,
      employeeName: employee.name,
      daysOff: [...new Set([...daysOff, ...daysBeforeStart])],
      preferenceMet: employee.preferredDayOff ? daysOff.includes(employee.preferredDayOff) : null,
    }];
    week.shiftAssignments = [
      ...(week.shiftAssignments ?? []),
      ...weekdayShifts.map((item) => ({
        employeeId: employee.id,
        employeeName: employee.name,
        gender: employee.gender ?? null,
        role: employee.role,
        day: item.day,
        shift: item.shift,
        isOff: false as const,
      })),
    ];
    const actualWeeklyMinutes = dailyShifts.reduce((total, item) => total + item.workedMinutes, 0);
    const partialWeek = startDate > weekStart;
    week.employeeSchedules = [
      ...(week.employeeSchedules ?? []),
      {
        ...generated,
        dailyShifts,
        actualWeeklyMinutes,
        expectedWeeklyMinutes: partialWeek ? actualWeeklyMinutes : generated.expectedWeeklyMinutes,
        differenceMinutes: partialWeek ? 0 : generated.differenceMinutes,
        pending: [...(generated.pending ?? []), ...(partialWeek ? [`${employee.name}: entrou na escala em ${startDate}; jornada calculada proporcionalmente nesta primeira semana.`] : [])],
      },
    ];

    for (let offset = 0; offset < 7; offset++) {
      const date = addDays(weekStart, offset);
      if (date < startDate || date > effectiveEndDate) continue;
      const day = weekdayOf(date);
      const daily = dailyShifts.find((item) => item.day === day);
      const shiftAssignment = weekdayShifts.find((item) => item.day === day);
      const isWorking = Boolean(daily) && !closedDays.includes(day);
      assignmentRows.push({
        employeeId: employee.id,
        date,
        isWorking,
        shift: isWorking ? (day === "SUNDAY" ? "SUNDAY" : shiftAssignment?.shift ?? daily?.shift ?? null) as Shift : null,
        startMinute: isWorking && daily ? minutes(daily.start) : null,
        endMinute: isWorking && daily ? minutes(daily.end) : null,
        breakStartMinute: null,
        breakEndMinute: null,
        lunchBreakMinutes: isWorking && daily ? daily.breakMinutes : null,
        isCoverage: false,
      });
      affectedDates.push(date);
    }

    if (generated.errors.length) pendingMessages.push(...generated.errors.map((message) => `${employee.name}: ${message}`));
    if (generated.pending.length) pendingMessages.push(...generated.pending.map((message) => `${employee.name}: ${message}`));
    week.pending = [...new Set([
      ...(week.pending ?? []),
      ...weekWarnings,
      ...generated.errors.map((message) => `${employee.name}: ${message}`),
      ...generated.pending.map((message) => `${employee.name}: ${message}`),
      ...(startDate > weekStart ? [`${employee.name}: entrou na escala em ${startDate}; jornada inicial proporcional.`] : []),
    ])];
    if (monthly) week.monthlyAssignments = (snapshot.monthlySundays ?? []).find((item: any) =>
      `${item.year}-${String(item.month).padStart(2, "0")}` === week.sunday.slice(0, 7),
    )?.assignments ?? [];
  }

  // Revalida os mínimos de caixa/operacional nas datas afetadas sem alterar
  // as atribuições já existentes dos demais funcionários.
  for (const date of [...new Set(affectedDates)]) {
    const day = weekdayOf(date);
    const dateWeek = (snapshot.weeks ?? []).find((week: any) =>
      date >= dateKey(week.weekStart) && date <= dateKey(week.weekEnd),
    );
    if ((dateWeek?.calendar?.closedDays ?? []).includes(day)) continue;
    const combined = [
      ...schedule.assignments.filter((item: any) => dateKey(item.date) === date),
      ...assignmentRows.filter((item) => item.date === date).map((item) => ({
        ...item,
        employee: { role: employee.role },
      })),
    ].filter((item: any) => item.isWorking);

    for (const setting of staffing.filter((item: any) => item.dayOfWeek === day)) {
      const working = combined.filter((item: any) => item.shift === setting.period);
      const cashiers = working.filter((item: any) => item.employee?.role === "CASHIER" || item.employee?.role === "BOTH").length;
      const operational = working.filter((item: any) => item.employee?.role === "OPERATIONAL" || item.employee?.role === "BOTH").length;
      if (cashiers < setting.minimumCashiers) {
        pendingMessages.push(`${date}: mínimo de ${setting.minimumCashiers} caixas não atendido após a inclusão (${cashiers} escalados).`);
      }
      if (operational < setting.minimumOperational) {
        pendingMessages.push(`${date}: mínimo de ${setting.minimumOperational} operacionais não atendido após a inclusão (${operational} escalados).`);
      }
    }
  }

  const uniquePendings = [...new Set(pendingMessages)];
  snapshot.pending = [...new Set([...(snapshot.pending ?? []), ...uniquePendings])];
  const saved = await saveScheduleEdits({
    scheduleId: input.scheduleId,
    assignments: assignmentRows,
    affectedDates: [...new Set(affectedDates)],
    pendings: uniquePendings.map((message) => ({
      employeeId: employee.id,
      date: null,
      code: "EDIT_NEW_EMPLOYEE",
      message,
    })),
    generationSnapshot: snapshot,
  });

  return {
    saved: true,
    ...saved,
    employeeId: employee.id,
    employeeName: employee.name,
    startDate,
    pendings: uniquePendings,
  };
}
