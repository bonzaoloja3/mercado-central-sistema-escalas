
import { apiRequest } from "./api";

// =====================================================
// TIPOS
// =====================================================

export type Weekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type ShiftType =
  | "OPENING"
  | "CLOSING"
  | "SUNDAY";

export type ScheduleStatus =
  | "GENERATED"
  | "PUBLISHED"
  | "ARCHIVED";

export type ScheduleEditMode =
  | "SWAP_EMPLOYEES"
  | "MOVE_OWN_DAY_OFF"
  | "SWAP_MONTHLY_SUNDAYS";

// =====================================================
// HORÁRIOS
// =====================================================

export interface DailyShift {
  employeeId: string;
  employeeName: string;
  day: Weekday;
  shift: ShiftType;
  start: string;
  end: string;
  breakMinutes: number;
  workedMinutes: number;
}

// =====================================================
// ESCALA DO FUNCIONÁRIO
// =====================================================

export interface EmployeeSchedule {
  success: boolean;
  employeeId: string;
  employeeName: string;
  expectedWeeklyMinutes: number;
  actualWeeklyMinutes: number;
  differenceMinutes: number;
  dailyShifts: DailyShift[];
  errors: string[];
}

// =====================================================
// FOLGAS
// =====================================================

export interface WeeklyDayOff {
  employeeId: string;
  employeeName: string;
  daysOff: Weekday[];
  preferenceMet: boolean;
}

// =====================================================
// ATRIBUIÇÕES DE TURNOS
// =====================================================

export interface WeeklyShiftAssignment {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN" | null;
  role: "CASHIER" | "OPERATIONAL";
  day: Weekday;
  shift: "OPENING" | "CLOSING";
  isOff: false;
}

// =====================================================
// SEMANA
// =====================================================

export interface ScheduleWeek {
  sunday: string;
  weekStart: string;
  weekEnd: string;

  sundayMonth?: number;
  sundayYear?: number;
  sundayIndex?: number;

  success: boolean;

  assignments: WeeklyDayOff[];
  shiftAssignments: WeeklyShiftAssignment[];
  employeeSchedules: EmployeeSchedule[];

  errors: string[];
  pending?: string[];

  calendar?: {
    closedDays: Weekday[];
    sundayClosed: boolean;
    events?: unknown[];
    holidays?: unknown[];
    additionalDaysOff?: number;
  };
}

// =====================================================
// DISTRIBUIÇÃO DOMINICAL
// =====================================================

export interface MonthlySundayAssignment {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN" | null;

  regularSundaySchedule: boolean[];
  coverageSundays: boolean[];
  sundaySchedule: boolean[];

  sundaysWorked: number;
  sundaysOff: number;
}

export interface MonthlySundayResult {
  month: number;
  year: number;
  sundayDates: string[];
  assignments: MonthlySundayAssignment[];
}

// =====================================================
// ESCALA MENSAL
// =====================================================

export interface MonthlySchedule {
  success: boolean;
  saved?: boolean;

  scheduleId?: string;
  version?: number;
  status?: ScheduleStatus;

  generatedAt?: string;
  publishedAt?: string | null;

  month: number;
  year: number;

  periodStart?: string;
  periodEnd?: string;

  sundayDates: string[];
  sundays: MonthlySundayAssignment[];
  monthlySundays: MonthlySundayResult[];

  weeks: ScheduleWeek[];

  errors: string[];
  pending?: string[];
}

// =====================================================
// RESPOSTA DE CONSULTA
// =====================================================

export interface LatestScheduleResponse {
  success: boolean;
  saved: boolean;

  scheduleId?: string;
  version?: number;
  status?: ScheduleStatus;

  generatedAt?: string;
  publishedAt?: string | null;

  month?: number;
  year?: number;

  periodStart?: string;
  periodEnd?: string;

  sundayDates?: string[];
  sundays?: MonthlySundayAssignment[];
  monthlySundays?: MonthlySundayResult[];

  weeks?: ScheduleWeek[];

  errors?: string[];
  pending?: string[];

  message?: string;
}

// =====================================================
// EDIÇÃO DE FOLGAS
// =====================================================

export interface ScheduleEditRequest {
  employeeId: string;
  date: string;

  mode: ScheduleEditMode;

  otherEmployeeId?: string;

  /**
   * Data da folga do outro funcionário
   * escolhida para realizar a troca.
   *
   * Utilizada somente em SWAP_EMPLOYEES.
   */
  otherDate?: string;

  /**
   * Data para a qual o próprio funcionário
   * deseja transferir sua folga.
   */
  targetDate?: string;

  reorganizeShifts?: boolean;
  ignoreRules?: boolean;
}

export interface ScheduleEditIssue {
  code?: string;
  message?: string;
  employeeId?: string;
  date?: string;
  [key: string]: unknown;
}

export interface ScheduleEditChange {
  employeeId: string;
  date: string;
  isWorking: boolean;
  shift: string | null;
  startMinute: number | null;
  endMinute: number | null;
  breakStartMinute?: number | null;
  breakEndMinute?: number | null;
  lunchBreakMinutes?: number | null;
  isCoverage?: boolean;
}

export interface ScheduleEditPreview {
  valid: boolean;
  changes?: ScheduleEditChange[];
  affectedDates?: string[];
  issues?: ScheduleEditIssue[];
  requiresConfirmation?: boolean;
}

export interface ScheduleEditConfirmation {
  saved: boolean;
  requiresConfirmation?: boolean;
  affectedDates?: string[];
  issues?: ScheduleEditIssue[];
  message?: string;
}

// =====================================================
// SERVIÇO
// =====================================================

export const scheduleService = {
  /**
   * Gera uma nova escala mensal.
   *
   * O backend calcula, valida e salva a escala
   * antes de retornar o resultado.
   */
  generate(month: number, year: number) {
    return apiRequest<MonthlySchedule>(
      "/api/schedule/generate",
      {
        method: "POST",
        body: JSON.stringify({
          month,
          year,
        }),
      },
    );
  },

  /**
   * Recupera a última escala não arquivada
   * armazenada no banco de dados.
   */
  getLatest() {
    return apiRequest<MonthlySchedule>(
      "/api/schedule/latest",
      {
        method: "GET",
      },
    );
  },

  /**
   * Recupera a escala já armazenada para um mês/ano.
   * Esta consulta nunca executa o gerador.
   */
  getByPeriod(month: number, year: number) {
    const params = new URLSearchParams({
      month: String(month),
      year: String(year),
    });

    return apiRequest<MonthlySchedule>(
      `/api/schedule/period?${params.toString()}`,
      {
        method: "GET",
      },
    );
  },

  /**
   * Simula uma edição de folga.
   *
   * Não salva nenhuma alteração.
   * Retorna os impactos e as regras violadas.
   */
  previewEdit(
    scheduleId: string,
    data: ScheduleEditRequest,
  ) {
    return apiRequest<ScheduleEditPreview>(
      `/api/schedule/${encodeURIComponent(scheduleId)}/edit/preview`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    );
  },

  /**
   * Confirma e salva uma edição de folga.
   *
   * ignoreRules permite confirmar violações
   * de regras operacionais. Erros estruturais
   * continuam sendo bloqueados pelo backend.
   */
  confirmEdit(
    scheduleId: string,
    data: ScheduleEditRequest,
  ) {
    return apiRequest<ScheduleEditConfirmation>(
      `/api/schedule/${encodeURIComponent(scheduleId)}/edit/confirm`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    );
  },
};
