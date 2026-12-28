/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Monta os horários diários individuais e calcula minutos trabalhados, intervalos e totais semanais.
- CONDICIONAIS: regime, domingo trabalhado, turnos atribuídos, dias fechados, feriados e configurações de intervalo.
- ERROS: inconsistências que o gerador classifica em errors afetam o success do funcionário e podem impedir a geração semanal.
- PENDÊNCIAS: situações não atendidas que são adicionadas a pending não são equivalentes a erro bloqueante.
- A carga horária e os horários definidos são calculados aqui; a validação deve ser lida junto das definições em shifts/*.rules.ts.
- OBRIGATÓRIA: valida a meta semanal de 42h; cada dia de fechamento total reduz a meta pela jornada-base que seria cumprida nesse dia.
*/


import type { Weekday } from "../days-off/weekly-days-off.rules.js";

export type ScheduleWorkRegime =
  | "SIX_BY_ONE"
  | "FIVE_BY_TWO";

export type ScheduleShiftPreference =
  | "OPENING"
  | "CLOSING"
  | "VARIABLE";

export type DailyShiftType =
  | "OPENING"
  | "CLOSING"
  | "SUNDAY";

export interface EmployeeDailyShiftInput {
  day: Exclude<Weekday, "SUNDAY">;
  shift: "OPENING" | "CLOSING";
}

export interface EmployeeHolidaySetting {
  day: Exclude<Weekday, "SUNDAY">;
  openingMinute: number;
  closingMinute: number;
}

export interface EmployeeShiftScheduleInput {
  employeeId: string;
  employeeName: string;
  workRegime: ScheduleWorkRegime;
  worksSunday: boolean;
  shiftPreference: ScheduleShiftPreference;
  weekdayShifts: EmployeeDailyShiftInput[];
  lunchBreakMinutes?: 60 | 90;
}

export interface EmployeeShiftScheduleOptions {
  closedDays?: Weekday[];
  holidays?: EmployeeHolidaySetting[];
  hasCalendarException?: boolean;
}

export interface GeneratedDailyShift {
  employeeId: string;
  employeeName: string;
  day: Weekday;
  shift: DailyShiftType;
  start: string;
  end: string;
  breakMinutes: number;
  workedMinutes: number;
}

export interface EmployeeShiftScheduleResult {
  success: boolean;
  employeeId: string;
  employeeName: string;
  expectedWeeklyMinutes: number;
  actualWeeklyMinutes: number;
  differenceMinutes: number;
  dailyShifts: GeneratedDailyShift[];
  errors: string[];
  pending: string[];
}

const WEEKLY_WORKLOAD_MINUTES = 42 * 60;

const HOLIDAY_SHIFT_THRESHOLD_MINUTES = 9 * 60 + 54;

const SUNDAY_SHIFT = {
  start: "07:45",
  end: "14:00",
  breakMinutes: 15,
  workedMinutes: 360,
};

const WEEKDAY_SHIFTS = {
  OPENING: {
    start: "08:00",
  },
} as const;

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTime(totalMinutes: number): string {
  const normalizedMinutes = Math.max(0, totalMinutes);

  const hours = Math.floor(normalizedMinutes / 60);
  const minutes = normalizedMinutes % 60;

  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
  ].join(":");
}

function getExpectedWeekdayCount(
  workRegime: ScheduleWorkRegime,
  worksSunday: boolean,
): number {
  if (workRegime === "SIX_BY_ONE") {
    return worksSunday ? 5 : 6;
  }

  return worksSunday ? 4 : 5;
}

function getDailyWorkedMinutes(
  workRegime: ScheduleWorkRegime,
  worksSunday: boolean,
): number {
  if (workRegime === "SIX_BY_ONE") {
    return worksSunday ? 432 : 420;
  }

  return worksSunday ? 540 : 504;
}

function getShiftStart(
  shift: "OPENING" | "CLOSING",
  worksSunday: boolean,
  lunchBreakMinutes: 60 | 90,
): string {
  if (shift === "OPENING") {
    return WEEKDAY_SHIFTS.OPENING.start;
  }

  const standardStart = worksSunday ? "09:30" : "10:06";

  if (lunchBreakMinutes === 60) {
    return minutesToTime(
      timeToMinutes(standardStart) + 30,
    );
  }

  return standardStart;
}

function getShiftEnd(
  start: string,
  workedMinutes: number,
  breakMinutes: number,
): string {
  return minutesToTime(
    timeToMinutes(start) + workedMinutes + breakMinutes,
  );
}

function getHolidayBreakMinutes(
  workedMinutes: number,
  configuredBreakMinutes: 60 | 90,
): number {
  if (workedMinutes < 4 * 60) {
    return 0;
  }

  if (workedMinutes <= 6 * 60 + 15) {
    return 15;
  }

  return configuredBreakMinutes;
}

function getHolidaySetting(
  day: Exclude<Weekday, "SUNDAY">,
  holidays: EmployeeHolidaySetting[],
): EmployeeHolidaySetting | undefined {
  return holidays.find((holiday) => holiday.day === day);
}

function validateHolidaySetting(
  holiday: EmployeeHolidaySetting,
): string | null {
  if (
    !Number.isFinite(holiday.openingMinute) ||
    !Number.isFinite(holiday.closingMinute)
  ) {
    return "Os horários do feriado são inválidos.";
  }

  if (
    holiday.openingMinute < 0 ||
    holiday.closingMinute > 24 * 60 ||
    holiday.openingMinute >= holiday.closingMinute
  ) {
    return "O horário de abertura e fechamento do feriado é inválido.";
  }

  return null;
}

function getMaximumHolidayWorkedMinutes(
  storeDuration: number,
  dailyWorkedMinutes: number,
  configuredBreakMinutes: 60 | 90,
): number {
  const maximumCandidate = Math.min(
    dailyWorkedMinutes,
    storeDuration,
  );

  for (
    let workedMinutes = maximumCandidate;
    workedMinutes >= 0;
    workedMinutes--
  ) {
    const breakMinutes = getHolidayBreakMinutes(
      workedMinutes,
      configuredBreakMinutes,
    );

    if (workedMinutes + breakMinutes <= storeDuration) {
      return workedMinutes;
    }
  }

  return 0;
}

function createDailyShift(
  input: EmployeeShiftScheduleInput,
  day: Exclude<Weekday, "SUNDAY">,
  shift: "OPENING" | "CLOSING",
  startMinute: number,
  workedMinutes: number,
  breakMinutes: number,
): GeneratedDailyShift {
  return {
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    day,
    shift,
    start: minutesToTime(startMinute),
    end: minutesToTime(
      startMinute + workedMinutes + breakMinutes,
    ),
    breakMinutes,
    workedMinutes,
  };
}

/**
 * Gera o turno de feriado.
 *
 * Para expedientes longos, a jornada começa na abertura
 * ou termina no fechamento, conforme o turno.
 *
 * Para expedientes curtos, tenta preservar o horário normal
 * e ajusta a jornada quando ela não cabe no expediente.
 */
function generateHolidayShift(
  input: EmployeeShiftScheduleInput,
  item: EmployeeDailyShiftInput,
  holiday: EmployeeHolidaySetting,
  dailyWorkedMinutes: number,
  configuredBreakMinutes: 60 | 90,
): {
  shift: GeneratedDailyShift | null;
  adjusted: boolean;
} {
  const opening = holiday.openingMinute;
  const closing = holiday.closingMinute;

  const storeDuration = closing - opening;

  const isLongHoliday =
    storeDuration > HOLIDAY_SHIFT_THRESHOLD_MINUTES;

  const normalStart = timeToMinutes(
    getShiftStart(
      item.shift,
      input.worksSunday,
      configuredBreakMinutes,
    ),
  );

  const normalBreak = getHolidayBreakMinutes(
    dailyWorkedMinutes,
    configuredBreakMinutes,
  );

  const normalEnd =
    normalStart + dailyWorkedMinutes + normalBreak;

  const normalFits =
    normalStart >= opening &&
    normalEnd <= closing;

  if (normalFits && !isLongHoliday) {
    return {
      shift: createDailyShift(
        input,
        item.day,
        item.shift,
        normalStart,
        dailyWorkedMinutes,
        normalBreak,
      ),
      adjusted: false,
    };
  }

  const workedMinutes = getMaximumHolidayWorkedMinutes(
    storeDuration,
    dailyWorkedMinutes,
    configuredBreakMinutes,
  );

  if (workedMinutes <= 0) {
    return {
      shift: null,
      adjusted: true,
    };
  }

  const breakMinutes = getHolidayBreakMinutes(
    workedMinutes,
    configuredBreakMinutes,
  );

  const totalMinutes = workedMinutes + breakMinutes;

  let startMinute: number;

  if (isLongHoliday) {
    startMinute =
      item.shift === "OPENING"
        ? opening
        : closing - totalMinutes;
  } else if (item.shift === "OPENING") {
    startMinute = Math.max(opening, normalStart);

    if (startMinute + totalMinutes > closing) {
      startMinute = opening;
    }
  } else {
    startMinute = Math.min(
      normalStart,
      closing - totalMinutes,
    );

    if (startMinute < opening) {
      startMinute = closing - totalMinutes;
    }
  }

  const endMinute = startMinute + totalMinutes;

  if (startMinute < opening || endMinute > closing) {
    return {
      shift: null,
      adjusted: true,
    };
  }

  return {
    shift: createDailyShift(
      input,
      item.day,
      item.shift,
      startMinute,
      workedMinutes,
      breakMinutes,
    ),
    adjusted: true,
  };
}

/**
 * Gera a jornada semanal de um funcionário.
 *
 * Regras não atendidas são registradas em pending.
 * Erros estruturais são registrados em errors.
 */
export function generateEmployeeShiftSchedule(
  input: EmployeeShiftScheduleInput,
  options: EmployeeShiftScheduleOptions = {},
): EmployeeShiftScheduleResult {
  const errors: string[] = [];
  const pending: string[] = [];
  const dailyShifts: GeneratedDailyShift[] = [];

  const lunchBreakMinutes = input.lunchBreakMinutes ?? 90;

  const closedDays = options.closedDays ?? [];
  const holidays = options.holidays ?? [];

  const expectedWeekdayCount = getExpectedWeekdayCount(
    input.workRegime,
    input.worksSunday,
  );

  const dailyWorkedMinutes = getDailyWorkedMinutes(
    input.workRegime,
    input.worksSunday,
  );

  // 1. VALIDAR E TRATAR DIAS DUPLICADOS

  const uniqueWeekdayShifts = new Map<
    Exclude<Weekday, "SUNDAY">,
    EmployeeDailyShiftInput
  >();

  for (const item of input.weekdayShifts) {
    const existing = uniqueWeekdayShifts.get(item.day);

    if (existing) {
      pending.push(
        `${input.employeeName}: existe mais de uma distribuição de turno para ${item.day}. Foi considerada a primeira configuração.`,
      );
      continue;
    }

    uniqueWeekdayShifts.set(item.day, item);
  }

  // 2. VALIDAR CONFIGURAÇÕES DE FERIADO

  const uniqueHolidays = new Map<
    Exclude<Weekday, "SUNDAY">,
    EmployeeHolidaySetting
  >();

  for (const holiday of holidays) {
    if (uniqueHolidays.has(holiday.day)) {
      pending.push(
        `${input.employeeName}: existem configurações duplicadas de feriado para ${holiday.day}. Foi considerada a primeira configuração.`,
      );
      continue;
    }

    uniqueHolidays.set(holiday.day, holiday);
  }

  // 3. GERAR TURNOS DE SEGUNDA A SÁBADO

  for (const item of uniqueWeekdayShifts.values()) {
    if (closedDays.includes(item.day)) {
      continue;
    }

    const holiday = uniqueHolidays.get(item.day);

    if (holiday) {
      const holidayError = validateHolidaySetting(holiday);

      if (holidayError) {
        pending.push(
          `${input.employeeName}: ${item.day}: ${holidayError} Foi utilizado o horário normal como alternativa.`,
        );
      } else {
        const result = generateHolidayShift(
          input,
          item,
          holiday,
          dailyWorkedMinutes,
          lunchBreakMinutes,
        );

        if (result.shift) {
          dailyShifts.push(result.shift);

          if (result.adjusted) {
            pending.push(
              `${input.employeeName}: ${item.day}: a jornada foi ajustada para caber no horário especial da loja. Jornada gerada: ${result.shift.start} às ${result.shift.end}, com ${result.shift.workedMinutes / 60} horas trabalhadas.`,
            );
          }

          continue;
        }

        pending.push(
          `${input.employeeName}: ${item.day}: não foi possível encaixar a jornada no horário especial. Foi utilizado o horário normal como alternativa.`,
        );
      }
    }

    // 4. HORÁRIO NORMAL OU ALTERNATIVA PARA FERIADO INVÁLIDO

    const start = getShiftStart(
      item.shift,
      input.worksSunday,
      lunchBreakMinutes,
    );

    const breakMinutes = lunchBreakMinutes;

    const end = getShiftEnd(
      start,
      dailyWorkedMinutes,
      breakMinutes,
    );

    dailyShifts.push({
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      day: item.day,
      shift: item.shift,
      start,
      end,
      breakMinutes,
      workedMinutes: dailyWorkedMinutes,
    });
  }

  // 5. VALIDAR QUANTIDADE DE DIAS TRABALHADOS

  const activeWeekdayShifts = [
    ...uniqueWeekdayShifts.values(),
  ].filter((item) => !closedDays.includes(item.day));

  if (!options.hasCalendarException) {
    if (activeWeekdayShifts.length !== expectedWeekdayCount) {
      pending.push(
        `${input.employeeName}: o regime ${input.workRegime} exige ${expectedWeekdayCount} dias trabalhados de segunda a sábado, considerando o domingo. Foram encontrados ${activeWeekdayShifts.length}.`,
      );
    }
  }

  // 6. DOMINGO

  if (
    input.worksSunday &&
    !closedDays.includes("SUNDAY")
  ) {
    dailyShifts.push({
      employeeId: input.employeeId,
      employeeName: input.employeeName,
      day: "SUNDAY",
      shift: "SUNDAY",
      start: SUNDAY_SHIFT.start,
      end: SUNDAY_SHIFT.end,
      breakMinutes: SUNDAY_SHIFT.breakMinutes,
      workedMinutes: SUNDAY_SHIFT.workedMinutes,
    });
  }

  // 7. CALCULAR CARGA HORÁRIA

  const actualWeeklyMinutes = dailyShifts.reduce(
    (total, item) => total + item.workedMinutes,
    0,
  );

  // Cada dia de fechamento total reduz a meta pela jornada-base
  // que esse funcionário cumpriria naquele dia.
  const closedWeekdays = closedDays.filter(
    (day): day is Exclude<Weekday, "SUNDAY"> => day !== "SUNDAY",
  );
  const expectedWeeklyMinutes = Math.max(
    0,
    WEEKLY_WORKLOAD_MINUTES -
      closedWeekdays.length * dailyWorkedMinutes,
  );
  const differenceMinutes = actualWeeklyMinutes - expectedWeeklyMinutes;

  if (differenceMinutes !== 0) {
    errors.push(
      `${input.employeeName}: jornada semanal inválida. Meta: ${(expectedWeeklyMinutes / 60).toFixed(2)}h; gerado: ${(actualWeeklyMinutes / 60).toFixed(2)}h; diferença: ${(Math.abs(differenceMinutes) / 60).toFixed(2)}h. A geração deve ser corrigida.`,
    );
  }

  // 8. RESULTADO

  return {
    success: errors.length === 0,
    employeeId: input.employeeId,
    employeeName: input.employeeName,
    expectedWeeklyMinutes,
    actualWeeklyMinutes,
    differenceMinutes,
    dailyShifts,
    errors,
    pending: [...new Set(pending)],
  };
}
