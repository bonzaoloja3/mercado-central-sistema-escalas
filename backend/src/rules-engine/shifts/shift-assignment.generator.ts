
import type { Weekday } from "../days-off/weekly-days-off.rules.js";

import type {
  StaffingRole,
  DailyStaffingSetting,
} from "../staffing/staffing.rules.js";

export type EmployeeShiftPreference =
  | "OPENING"
  | "CLOSING"
  | "VARIABLE";

export interface ShiftAssignmentEmployee {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN" | null;
  role: StaffingRole;
  shiftPreference: EmployeeShiftPreference;
  daysOff: Weekday[];
  coversBothPeriods?: boolean;
  /** Dias em que deve cobrir abertura por estar cobrindo outro funcionário. */
  mustOpenDays?: Weekday[];
}

export interface ShiftAssignment {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN" | null;
  role: StaffingRole;
  day: Weekday;
  shift: "OPENING" | "CLOSING";
  isOff: false;
  coversBothPeriods?: boolean;
  isCoverage?: boolean;
}

export interface ShiftAssignmentError {
  day: Weekday;
  message: string;
}

export interface ShiftAssignmentResult {
  success: boolean;
  assignments: ShiftAssignment[];
  errors: ShiftAssignmentError[];
  pending: ShiftAssignmentError[];
  totalPenalty: number;
}

const WEEKDAYS: Weekday[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

type Shift = "OPENING" | "CLOSING";

interface Candidate {
  assignments: ShiftAssignment[];
  score: number;
}

const PENALTIES = {
  STAFFING_SHORTAGE: 100000,
  NO_MAN_CLOSING: 10000,
  SHIFT_CHANGE: 3,
  UNBALANCED_DISTRIBUTION: 2,
};

function getSetting(
  settings: DailyStaffingSetting[],
  day: Weekday,
  period: Shift,
): DailyStaffingSetting {
  return (
    settings.find(
      (setting) =>
        setting.dayOfWeek === day &&
        setting.period === period,
    ) ?? {
      dayOfWeek: day,
      period,
      minimumCashiers: 0,
      minimumOperational: 0,
    }
  );
}

function getStaffingDeficits(
  assignments: ShiftAssignment[],
  settings: DailyStaffingSetting[],
  day: Weekday,
): {
  period: Shift;
  role: StaffingRole;
  required: number;
  actual: number;
  missing: number;
}[] {
  const deficits: {
    period: Shift;
    role: StaffingRole;
    required: number;
    actual: number;
    missing: number;
  }[] = [];

  for (const period of ["OPENING", "CLOSING"] as const) {
    const setting = getSetting(settings, day, period);

    const periodAssignments = assignments.filter(
      (item) =>
        item.shift === period ||
        item.coversBothPeriods === true,
    );

    const cashiers = periodAssignments.filter(
      (item) => item.role === "CASHIER" || item.role === "BOTH",
    );

    const operational = periodAssignments.filter(
      (item) => item.role === "OPERATIONAL" || item.role === "BOTH",
    );

    if (cashiers.length < setting.minimumCashiers) {
      deficits.push({
        period,
        role: "CASHIER",
        required: setting.minimumCashiers,
        actual: cashiers.length,
        missing: setting.minimumCashiers - cashiers.length,
      });
    }

    if (operational.length < setting.minimumOperational) {
      deficits.push({
        period,
        role: "OPERATIONAL",
        required: setting.minimumOperational,
        actual: operational.length,
        missing: setting.minimumOperational - operational.length,
      });
    }
  }

  return deficits;
}

function hasManClosing(
  assignments: ShiftAssignment[],
): boolean {
  return assignments.some(
    (item) =>
      item.gender === "MAN" &&
      (
        item.shift === "CLOSING" ||
        item.coversBothPeriods === true
      ),
  );
}

function createAssignments(
  employees: ShiftAssignmentEmployee[],
  day: Weekday,
  shifts: Map<string, Shift>,
): ShiftAssignment[] {
  return employees.map((employee) => ({
    employeeId: employee.employeeId,
    employeeName: employee.employeeName,
    gender: employee.gender,
    role: employee.role,
    day,
    shift: shifts.get(employee.employeeId) ?? "OPENING",
    isOff: false,
    coversBothPeriods: employee.coversBothPeriods ?? false,
    isCoverage: employee.mustOpenDays?.includes(day) ?? false,
  }));
}

function calculateCandidateScore(
  assignments: ShiftAssignment[],
  settings: DailyStaffingSetting[],
  day: Weekday,
  previousAssignments: ShiftAssignment[],
): number {
  let score = 0;

  const deficits = getStaffingDeficits(
    assignments,
    settings,
    day,
  );

  for (const deficit of deficits) {
    score += deficit.missing * PENALTIES.STAFFING_SHORTAGE;
  }

  if (!hasManClosing(assignments)) {
    score += PENALTIES.NO_MAN_CLOSING;
  }

  for (const assignment of assignments) {
    const previous = previousAssignments.find(
      (item) => item.employeeId === assignment.employeeId,
    );

    if (previous && previous.shift !== assignment.shift) {
      score += PENALTIES.SHIFT_CHANGE;
    }
  }

  const openingCount = assignments.filter(
    (item) =>
      item.shift === "OPENING" ||
      item.coversBothPeriods === true,
  ).length;

  const closingCount = assignments.filter(
    (item) =>
      item.shift === "CLOSING" ||
      item.coversBothPeriods === true,
  ).length;

  score +=
    Math.abs(openingCount - closingCount) *
    PENALTIES.UNBALANCED_DISTRIBUTION;

  return score;
}

function generateDayPending(
  day: Weekday,
  assignments: ShiftAssignment[],
  employees: ShiftAssignmentEmployee[],
  settings: DailyStaffingSetting[],
): ShiftAssignmentError[] {
  const pending: ShiftAssignmentError[] = [];

  const deficits = getStaffingDeficits(
    assignments,
    settings,
    day,
  );

  for (const deficit of deficits) {
    const roleName =
      deficit.role === "CASHIER"
        ? "caixas"
        : "operacionais";

    const periodName =
      deficit.period === "OPENING"
        ? "abertura"
        : "fechamento";

    pending.push({
      day,
      message:
        `${periodName}: são necessários ${deficit.required} ${roleName}, ` +
        `mas foram distribuídos ${deficit.actual}. ` +
        `Faltam ${deficit.missing}.`,
    });
  }

  if (!hasManClosing(assignments)) {
    const availableMen = employees.filter(
      (employee) => employee.gender === "MAN",
    );

    if (availableMen.length === 0) {
      pending.push({
        day,
        message:
          "Não existe nenhum homem disponível para cumprir a regra de pelo menos um homem no fechamento.",
      });
    } else {
      pending.push({
        day,
        message:
          "Nenhum homem foi distribuído para o fechamento. As preferências cadastradas dos funcionários foram preservadas.",
      });
    }
  }

  // Verificação de segurança das preferências cadastradas.
  for (const employee of employees) {
    if (
      employee.shiftPreference === "VARIABLE" ||
      employee.mustOpenDays?.includes(day)
    ) {
      continue;
    }

    const assignment = assignments.find(
      (item) => item.employeeId === employee.employeeId,
    );

    if (
      assignment &&
      assignment.shift !== employee.shiftPreference
    ) {
      pending.push({
        day,
        message:
          `${employee.employeeName}: preferência de ${employee.shiftPreference === "OPENING" ? "abertura" : "fechamento"} não atendida. ` +
          `Foi distribuído para ${assignment.shift === "OPENING" ? "abertura" : "fechamento"}.`,
      });
    }
  }

  return pending;
}

function generateDayAssignments(
  day: Weekday,
  employees: ShiftAssignmentEmployee[],
  settings: DailyStaffingSetting[],
  previousAssignments: ShiftAssignment[],
): Candidate {
  const availableEmployees = employees.filter(
    (employee) => !employee.daysOff.includes(day),
  );

  let bestCandidate: Candidate | null = null;

  const shifts = new Map<string, Shift>();

  function evaluateCombination(): void {
    const assignments = createAssignments(
      availableEmployees,
      day,
      shifts,
    );

    const score = calculateCandidateScore(
      assignments,
      settings,
      day,
      previousAssignments,
    );

    if (!bestCandidate || score < bestCandidate.score) {
      bestCandidate = {
        assignments,
        score,
      };
    }
  }

  function buildCombination(index: number): void {
    if (index === availableEmployees.length) {
      evaluateCombination();
      return;
    }

    const employee = availableEmployees[index];

    // 1. Cobertura obrigatória: abertura tem prioridade.
    if (employee.mustOpenDays?.includes(day)) {
      shifts.set(employee.employeeId, "OPENING");
      buildCombination(index + 1);
    }

    // 2. Funcionário cadastrado para abertura:
    // não pode ser distribuído para fechamento.
    else if (employee.shiftPreference === "OPENING") {
      shifts.set(employee.employeeId, "OPENING");
      buildCombination(index + 1);
    }

    // 3. Funcionário cadastrado para fechamento:
    // não pode ser distribuído para abertura.
    else if (employee.shiftPreference === "CLOSING") {
      shifts.set(employee.employeeId, "CLOSING");
      buildCombination(index + 1);
    }

    // 4. Funcionário variável:
    // pode ser distribuído em qualquer um dos dois turnos.
    else {
      shifts.set(employee.employeeId, "OPENING");
      buildCombination(index + 1);

      shifts.set(employee.employeeId, "CLOSING");
      buildCombination(index + 1);
    }

    shifts.delete(employee.employeeId);
  }

  buildCombination(0);

  return (
    bestCandidate ?? {
      assignments: [],
      score: 0,
    }
  );
}

export function generateWeeklyShiftAssignments(
  employees: ShiftAssignmentEmployee[],
  settings: DailyStaffingSetting[],
  closedDays: Weekday[] = [],
): ShiftAssignmentResult {
  const assignments: ShiftAssignment[] = [];
  const errors: ShiftAssignmentError[] = [];
  const pending: ShiftAssignmentError[] = [];

  if (employees.length === 0) {
    return {
      success: false,
      assignments: [],
      errors: [
        {
          day: "MONDAY",
          message: "Não existem funcionários para distribuir.",
        },
      ],
      pending: [],
      totalPenalty: 0,
    };
  }

  const employeeIds = employees.map(
    (employee) => employee.employeeId,
  );

  if (new Set(employeeIds).size !== employeeIds.length) {
    return {
      success: false,
      assignments: [],
      errors: [
        {
          day: "MONDAY",
          message: "Existem funcionários duplicados na lista.",
        },
      ],
      pending: [],
      totalPenalty: 0,
    };
  }

  let totalPenalty = 0;

  for (const day of WEEKDAYS) {
    if (closedDays.includes(day)) {
      continue;
    }

    const previousDayIndex = WEEKDAYS.indexOf(day) - 1;

    const previousDay =
      previousDayIndex >= 0
        ? WEEKDAYS[previousDayIndex]
        : null;

    const previousAssignments = previousDay
      ? assignments.filter(
          (item) => item.day === previousDay,
        )
      : [];

    const availableEmployees = employees.filter(
      (employee) => !employee.daysOff.includes(day),
    );

    const result = generateDayAssignments(
      day,
      employees,
      settings,
      previousAssignments,
    );

    assignments.push(...result.assignments);

    totalPenalty += result.score;

    const dayPending = generateDayPending(
      day,
      result.assignments,
      availableEmployees,
      settings,
    );

    pending.push(...dayPending);
  }

  return {
    success: true,
    assignments,
    errors,
    pending,
    totalPenalty,
  };
}
