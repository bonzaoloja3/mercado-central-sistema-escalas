
/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Gera a distribuição mensal de domingos, avalia combinações e pontua violações.
- CONDICIONAIS: gênero, cadastro de trabalho aos domingos, quantidade de domingos abertos, histórico anterior, regras fixas por data, cobertura e exigência de equipe.
- MALEÁVEIS/PENALIZADAS: cobertura, déficit de equipe, alternância e outras violações entram na pontuação; o gerador procura a melhor combinação e pode reportar pendências.
- BLOQUEANTES: entradas inválidas ou ausência de solução aceitável conforme as verificações finais do próprio gerador retornam success=false.
- Não confundir a pontuação/penalidade com uma proibição absoluta; consultar o resultado final e a forma como o serviço mensal trata success e pending.
- OBRIGATÓRIAS: alternância dominical das mulheres, exatamente um domingo de folga para homens que trabalham aos domingos e mínimos de caixas/operacionais em cada domingo.
*/

import type { SundayGender } from "./monthly-sundays.rules.js";

// =====================================================
// TIPOS
// =====================================================

export interface MonthlySundayDateOffRule {
  date: Date | string;
  type: "CANNOT_OFF" | "MUST_OFF";
}

export interface MonthlySundayEmployee {
  employeeId: string;
  employeeName: string;
  gender: SundayGender | null;
  worksSunday: boolean;
  role?: "CASHIER" | "OPERATIONAL" | "BOTH";
  fixedDayOff?: string | null;
  preferredDayOff?: string | null;
  dateOffRules?: MonthlySundayDateOffRule[];
}

export interface MonthlySundayCoverageRelation {
  coveringEmployeeId: string;
  coveredEmployeeId: string;
}

export interface MonthlySundayStaffingRequirement {
  minimumCashiers: number;
  minimumOperational: number;
}

export interface MonthlySundayAssignment {
  employeeId: string;
  employeeName: string;
  gender: SundayGender | null;
  regularSundaySchedule: boolean[];
  coverageSundays: boolean[];
  sundaySchedule: boolean[];
  sundaysWorked: number;
  sundaysOff: number;
}

export interface MonthlySundayGenerationResult {
  success: boolean;
  assignments: MonthlySundayAssignment[];
  errors: string[];
  pending: string[];
  totalPenalty: number;
}

export type PreviousSundayWork = Record<string, boolean>;

export type FixedSundayWork = Record<
  string,
  Record<string, boolean>
>;

type Schedule = boolean[];

interface EffectiveSchedules {
  actual: Map<string, Schedule>;
  coverage: Map<string, Schedule>;
  uncovered: Array<{
    covered: MonthlySundayEmployee;
    sunday: number;
  }>;
}

interface Score {
  staffingDeficit: number;
  mandatoryViolations: number;
  maleViolations: number;
  coverageViolations: number;
  alternationViolations: number;
  preferredDayOffViolations: number;
}

const MAX_OPTIMIZATION_PASSES = 20;

const PENALTIES = {
  STAFFING: 1_000_000,
  MANDATORY: 100_000,
  MALE: 50_000,
  COVERAGE: 20_000,
  ALTERNATION: 100,
  PREFERRED_DAY_OFF: 10,
};

// =====================================================
// DATAS
// =====================================================

function normalizeDate(date: Date | string): string {
  if (typeof date === "string") {
    return date.slice(0, 10);
  }

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const [year, month, day] = date.split("-").map(Number);

  const parsed = new Date(
    Date.UTC(year, month - 1, day),
  );

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isSunday(date: string): boolean {
  const [year, month, day] = date.split("-").map(Number);

  return new Date(
    Date.UTC(year, month - 1, day),
  ).getUTCDay() === 0;
}

function getMonthKey(date: string): string {
  return date.slice(0, 7);
}

// =====================================================
// COMPLETUDE DO MÊS E HISTÓRICO MENSAL
// =====================================================

/**
 * Identifica os domingos do mês já registrados no histórico.
 *
 * O histórico pode conter domingos anteriores ao início
 * do período atual de geração.
 */
function getHistoricalMonthDates(
  fixedSundayWork: FixedSundayWork,
  monthKey: string,
): Set<string> {
  const dates = new Set<string>();

  for (const employeeDates of Object.values(fixedSundayWork)) {
    for (const date of Object.keys(employeeDates)) {
      if (
        getMonthKey(date) === monthKey &&
        isValidDate(date) &&
        isSunday(date)
      ) {
        dates.add(date);
      }
    }
  }

  return dates;
}

/**
 * Só considera o mês completo quando todos os domingos
 * daquele mês estão representados pelo histórico ou
 * pela geração atual.
 */
function isCompleteMonth(
  allMonthSundayDates: string[],
  generationSundayDates: string[],
  closedSundayDates: string[],
  fixedSundayWork: FixedSundayWork,
): boolean {
  if (allMonthSundayDates.length === 0) {
    return false;
  }

  const monthKey = getMonthKey(allMonthSundayDates[0]);

  if (
    allMonthSundayDates.some(
      (date) => getMonthKey(date) !== monthKey,
    ) ||
    generationSundayDates.some(
      (date) => getMonthKey(date) !== monthKey,
    ) ||
    closedSundayDates.some(
      (date) => getMonthKey(date) !== monthKey,
    )
  ) {
    return false;
  }

  const expectedDates = new Set(allMonthSundayDates);
  const coveredDates = getHistoricalMonthDates(
    fixedSundayWork,
    monthKey,
  );

  for (const date of generationSundayDates) {
    coveredDates.add(date);
  }

  // Fechamento da loja cobre a data para determinar a completude
  // do calendário, mas nunca entra na contagem de folga individual.
  for (const date of closedSundayDates) {
    coveredDates.add(date);
  }

  return (
    expectedDates.size === allMonthSundayDates.length &&
    [...expectedDates].every((date) => coveredDates.has(date))
  );
}

/**
 * Soma as folgas dominicais do homem no mês inteiro:
 * - domingos anteriores registrados no banco;
 * - domingos da geração atual.
 *
 * Um mesmo domingo nunca é contado duas vezes.
 */
function countMaleMonthlyDaysOff(
  employeeId: string,
  schedule: Schedule,
  sundayDates: string[],
  fixedSundayWork: FixedSundayWork,
): number {
  if (sundayDates.length === 0) {
    return 0;
  }

  const monthKey = getMonthKey(sundayDates[0]);

  let daysOff = 0;

  const historical = fixedSundayWork[employeeId] ?? {};

  for (const [date, works] of Object.entries(historical)) {
    if (
      getMonthKey(date) === monthKey &&
      !sundayDates.includes(date) &&
      works === false
    ) {
      daysOff++;
    }
  }

  daysOff += schedule.filter(
    (works) => !works,
  ).length;

  return daysOff;
}

// =====================================================
// REGRAS INDIVIDUAIS
// =====================================================

function getSundayRule(
  employee: MonthlySundayEmployee,
  sundayDate: string,
): "CANNOT_OFF" | "MUST_OFF" | null {
  const rules = employee.dateOffRules ?? [];

  if (
    rules.some(
      (rule) =>
        normalizeDate(rule.date) === sundayDate &&
        rule.type === "CANNOT_OFF",
    )
  ) {
    return "CANNOT_OFF";
  }

  if (
    rules.some(
      (rule) =>
        normalizeDate(rule.date) === sundayDate &&
        rule.type === "MUST_OFF",
    )
  ) {
    return "MUST_OFF";
  }

  return null;
}

function addPending(
  pending: string[],
  message: string,
): void {
  if (!pending.includes(message)) {
    pending.push(message);
  }
}

// =====================================================
// HISTÓRICO FIXADO
// =====================================================

function getFixedSundayValue(
  employeeId: string,
  sundayDate: string,
  fixedSundayWork: FixedSundayWork,
): boolean | undefined {
  return fixedSundayWork[employeeId]?.[sundayDate];
}

function isFixedSunday(
  employeeId: string,
  sundayDate: string,
  fixedSundayWork: FixedSundayWork,
): boolean {
  return (
    getFixedSundayValue(
      employeeId,
      sundayDate,
      fixedSundayWork,
    ) !== undefined
  );
}

function validateFixedSundayWork(
  employees: MonthlySundayEmployee[],
  fixedSundayWork: FixedSundayWork,
  sundayDates: string[],
): string[] {
  const errors: string[] = [];

  const employeeIds = new Set(
    employees.map((employee) => employee.employeeId),
  );

  for (const [employeeId, dates] of Object.entries(
    fixedSundayWork,
  )) {
    if (!employeeIds.has(employeeId)) {
      errors.push(
        `O histórico dominical contém um funcionário inexistente: ${employeeId}.`,
      );

      continue;
    }

    for (const [date, works] of Object.entries(dates)) {
      if (!isValidDate(date) || !isSunday(date)) {
        errors.push(
          `O histórico dominical contém uma data inválida: ${date}.`,
        );

        continue;
      }

      if (typeof works !== "boolean") {
        errors.push(
          `O histórico de ${employeeId} em ${date} deve ser verdadeiro ou falso.`,
        );
      }
    }
  }

  for (const date of sundayDates) {
    if (!isSunday(date)) {
      errors.push(
        `A data ${date} não é um domingo válido.`,
      );
    }
  }

  return errors;
}

// =====================================================
// CONTAGEM E PONTUAÇÃO
// =====================================================

function countWorked(schedule: Schedule): number {
  return schedule.filter(Boolean).length;
}

function getRuleViolations(
  employee: MonthlySundayEmployee,
  schedule: Schedule,
  sundayDates: string[],
): number {
  let violations = 0;

  for (let i = 0; i < sundayDates.length; i++) {
    const rule = getSundayRule(
      employee,
      sundayDates[i],
    );

    if (rule === "MUST_OFF" && schedule[i]) {
      violations++;
    }

    if (rule === "CANNOT_OFF" && !schedule[i]) {
      violations++;
    }
  }

  return violations;
}

function getAlternationViolations(
  schedule: Schedule,
  previousWork: boolean | undefined,
): number {
  let violations = 0;
  let previous = previousWork;

  for (const works of schedule) {
    if (
      previous !== undefined &&
      works === previous
    ) {
      violations++;
    }

    previous = works;
  }

  return violations;
}

// =====================================================
// GERAR OPÇÕES
// =====================================================

function createOptions(
  employee: MonthlySundayEmployee,
  sundayDates: string[],
  fixedSundayWork: FixedSundayWork = {},
  previousSundayWork: PreviousSundayWork = {},
): Schedule[] {
  const fixed =
    fixedSundayWork[employee.employeeId] ?? {};

  const count = sundayDates.length;

  if (!employee.worksSunday) {
    const schedule = Array(count).fill(false) as Schedule;

    for (let i = 0; i < count; i++) {
      if (
        getSundayRule(employee, sundayDates[i]) ===
        "CANNOT_OFF"
      ) {
        schedule[i] = true;
      }

      const fixedValue = fixed[sundayDates[i]];

      if (fixedValue !== undefined) {
        schedule[i] = fixedValue;
      }
    }

    return [schedule];
  }

  const options: Schedule[] = [];

  const previous =
    employee.gender === "WOMAN"
      ? previousSundayWork[employee.employeeId]
      : undefined;

  for (let mask = 0; mask < 2 ** count; mask++) {
    const schedule = sundayDates.map(
      (_, index) => Boolean(mask & (1 << index)),
    );

    const respectsHistory = sundayDates.every(
      (date, index) => {
        const fixedValue = fixed[date];

        return (
          fixedValue === undefined ||
          schedule[index] === fixedValue
        );
      },
    );

    if (!respectsHistory) {
      continue;
    }

    if (
      employee.gender === "WOMAN" &&
      employee.fixedDayOff !== "SUNDAY"
    ) {
      let last = previous;
      let alternates = true;

      for (const works of schedule) {
        if (
          last !== undefined &&
          works === last
        ) {
          alternates = false;
          break;
        }

        last = works;
      }

      if (!alternates) {
        continue;
      }
    }

    options.push(schedule);
  }

  return options;
}

// =====================================================
// CLONAR ESCALAS
// =====================================================

function cloneSchedules(
  schedules: Map<string, Schedule>,
): Map<string, Schedule> {
  return new Map(
    [...schedules.entries()].map(
      ([id, schedule]) => [id, [...schedule]],
    ),
  );
}

// =====================================================
// COBERTURAS
// =====================================================

function applyCoverage(
  employees: MonthlySundayEmployee[],
  regularSchedules: Map<string, Schedule>,
  relations: MonthlySundayCoverageRelation[],
  sundayDates: string[],
  fixedSundayWork: FixedSundayWork,
): EffectiveSchedules {
  const employeeMap = new Map(
    employees.map((employee) => [
      employee.employeeId,
      employee,
    ]),
  );

  const actual = cloneSchedules(regularSchedules);

  const coverage = new Map<string, Schedule>();

  for (const employee of employees) {
    coverage.set(
      employee.employeeId,
      Array(sundayDates.length).fill(false),
    );
  }

  const uncovered: EffectiveSchedules["uncovered"] = [];

  for (
    let sunday = 0;
    sunday < sundayDates.length;
    sunday++
  ) {
    const usedCoverers = new Set<string>();

    for (const relation of relations) {
      const covered = employeeMap.get(
        relation.coveredEmployeeId,
      );

      const covering = employeeMap.get(
        relation.coveringEmployeeId,
      );

      if (!covered || !covering) {
        continue;
      }

      const coveredSchedule = actual.get(
        covered.employeeId,
      )!;

      const coveringSchedule = actual.get(
        covering.employeeId,
      )!;

      if (coveredSchedule[sunday]) {
        continue;
      }

      if (usedCoverers.has(covering.employeeId)) {
        continue;
      }

      const sundayDate = sundayDates[sunday];

      const fixedValue = getFixedSundayValue(
        covering.employeeId,
        sundayDate,
        fixedSundayWork,
      );

      if (fixedValue === false) {
        continue;
      }

      if (
        getSundayRule(covering, sundayDate) ===
        "MUST_OFF"
      ) {
        continue;
      }

      if (
        covering.gender === "WOMAN" &&
        covering.worksSunday &&
        !coveringSchedule[sunday]
      ) {
        continue;
      }

      if (
        covering.gender === "MAN" &&
        covering.worksSunday &&
        !coveringSchedule[sunday]
      ) {
        continue;
      }

      if (
        !covering.worksSunday &&
        getSundayRule(covering, sundayDate) !==
          "CANNOT_OFF"
      ) {
        continue;
      }

      if (!coveringSchedule[sunday]) {
        continue;
      }

      coverage.get(covering.employeeId)![sunday] = true;

      usedCoverers.add(covering.employeeId);
    }
  }

  for (const relation of relations) {
    const covered = employeeMap.get(
      relation.coveredEmployeeId,
    );

    const covering = employeeMap.get(
      relation.coveringEmployeeId,
    );

    if (!covered || !covering) {
      continue;
    }

    const coveredSchedule = actual.get(
      covered.employeeId,
    )!;

    const coveringSchedule = actual.get(
      covering.employeeId,
    )!;

    for (
      let sunday = 0;
      sunday < sundayDates.length;
      sunday++
    ) {
      if (
        !coveredSchedule[sunday] &&
        !coveringSchedule[sunday]
      ) {
        uncovered.push({
          covered,
          sunday,
        });
      }
    }
  }

  return {
    actual,
    coverage,
    uncovered,
  };
}

// =====================================================
// COMPARAÇÃO DE PONTUAÇÃO
// =====================================================

function compareScores(
  a: Score,
  b: Score,
): number {
  const keys: (keyof Score)[] = [
    "staffingDeficit",
    "mandatoryViolations",
    "maleViolations",
    "coverageViolations",
    "alternationViolations",
    "preferredDayOffViolations",
  ];

  for (const key of keys) {
    if (a[key] !== b[key]) {
      return a[key] - b[key];
    }
  }

  return 0;
}

// =====================================================
// CALCULAR PONTUAÇÃO
// =====================================================

export function getSundayStaffingCounts(
  working: MonthlySundayEmployee[],
  requirement: MonthlySundayStaffingRequirement,
): { cashiers: number; operational: number; deficit: number } {
  const fixedCashiers = working.filter(
    (employee) => employee.role === "CASHIER",
  ).length;

  const fixedOperational = working.filter(
    (employee) => employee.role === "OPERATIONAL",
  ).length;

  const combined = working.filter(
    (employee) => employee.role === "BOTH",
  ).length;

  let best = {
    cashiers: fixedCashiers,
    operational: fixedOperational + combined,
    deficit: Number.POSITIVE_INFINITY,
  };

  for (
    let combinedAsCashier = 0;
    combinedAsCashier <= combined;
    combinedAsCashier++
  ) {
    const cashiers = fixedCashiers + combinedAsCashier;

    const operational =
      fixedOperational + combined - combinedAsCashier;

    const deficit =
      Math.max(0, requirement.minimumCashiers - cashiers) +
      Math.max(0, requirement.minimumOperational - operational);

    if (deficit < best.deficit) {
      best = { cashiers, operational, deficit };
    }
  }

  if (best.deficit > 0) {
    const dualCashiers = fixedCashiers + combined;
    const dualOperational = fixedOperational + combined;

    const dualDeficit =
      Math.max(0, requirement.minimumCashiers - dualCashiers) +
      Math.max(0, requirement.minimumOperational - dualOperational);

    return {
      cashiers: dualCashiers,
      operational: dualOperational,
      deficit: dualDeficit,
    };
  }

  return best;
}

function scoreSchedules(
  employees: MonthlySundayEmployee[],
  men: MonthlySundayEmployee[],
  dates: string[],
  schedules: Map<string, Schedule>,
  relations: MonthlySundayCoverageRelation[],
  previousWork: PreviousSundayWork,
  requirement: MonthlySundayStaffingRequirement,
  fixedSundayWork: FixedSundayWork,
  validateMonthlyMaleRule: boolean,
): {
  score: Score;
  effective: EffectiveSchedules;
} {
  const effective = applyCoverage(
    employees,
    schedules,
    relations,
    dates,
    fixedSundayWork,
  );

  let staffingDeficit = 0;
  let mandatoryViolations = 0;
  let maleViolations = 0;
  let alternationViolations = 0;
  let preferredDayOffViolations = 0;

  // PRIORIDADE 1: EQUIPE MÍNIMA.
  for (let sunday = 0; sunday < dates.length; sunday++) {
    const working = employees.filter(
      (employee) =>
        effective.actual.get(employee.employeeId)?.[sunday],
    );

    const counts = getSundayStaffingCounts(working, requirement);
    staffingDeficit += counts.deficit;
  }

  // PRIORIDADE 2: REGRAS OBRIGATÓRIAS.
  for (const employee of employees) {
    mandatoryViolations += getRuleViolations(
      employee,
      effective.actual.get(employee.employeeId)!,
      dates,
    );
  }

  // PRIORIDADE 3: REGRAS MENSAIS DOS HOMENS.
  // Só pontua a quantidade de folgas quando o mês inteiro
  // está representado pelo histórico e pela geração atual.
  if (validateMonthlyMaleRule) {
    for (const man of men) {
      const schedule = effective.actual.get(
        man.employeeId,
      )!;

      const offCount = countMaleMonthlyDaysOff(
        man.employeeId,
        schedule,
        dates,
        fixedSundayWork,
      );

      maleViolations += Math.abs(offCount - 1);
    }

    for (let sunday = 0; sunday < dates.length; sunday++) {
      const menOff = men.filter(
        (man) =>
          !effective.actual.get(man.employeeId)?.[sunday],
      );

      maleViolations += Math.max(
        0,
        menOff.length - 1,
      );
    }
  }

  // Preferência por domingo é flexível.
  for (const employee of employees) {
    if (employee.preferredDayOff !== "SUNDAY") continue;

    const schedule = effective.actual.get(
      employee.employeeId,
    ) ?? [];

    preferredDayOffViolations += schedule.filter(Boolean).length;
  }

  // PRIORIDADE 4 E 5: COBERTURA E ALTERNÂNCIA.
  for (const employee of employees) {
    if (
      employee.gender === "WOMAN" &&
      employee.worksSunday &&
      employee.fixedDayOff !== "SUNDAY"
    ) {
      alternationViolations += getAlternationViolations(
        effective.actual.get(employee.employeeId)!,
        previousWork[employee.employeeId],
      );
    }
  }

  return {
    score: {
      staffingDeficit,
      mandatoryViolations,
      maleViolations,
      coverageViolations: effective.uncovered.length,
      alternationViolations,
      preferredDayOffViolations,
    },
    effective,
  };
}

// =====================================================
// CONVERTER PONTUAÇÃO EM PENALIDADE
// =====================================================

function scoreToPenalty(score: Score): number {
  return (
    score.staffingDeficit * PENALTIES.STAFFING +
    score.mandatoryViolations * PENALTIES.MANDATORY +
    score.maleViolations * PENALTIES.MALE +
    score.coverageViolations * PENALTIES.COVERAGE +
    score.alternationViolations * PENALTIES.ALTERNATION +
    score.preferredDayOffViolations * PENALTIES.PREFERRED_DAY_OFF
  );
}

// =====================================================
// PENDÊNCIAS
// =====================================================

function generatePending(
  employees: MonthlySundayEmployee[],
  men: MonthlySundayEmployee[],
  dates: string[],
  effective: EffectiveSchedules,
  requirement: MonthlySundayStaffingRequirement,
  fixedSundayWork: FixedSundayWork,
  validateMonthlyMaleRule: boolean,
): string[] {
  const pending: string[] = [];

  // EQUIPE MÍNIMA.
  for (let sunday = 0; sunday < dates.length; sunday++) {
    const working = employees.filter(
      (employee) =>
        effective.actual.get(employee.employeeId)?.[sunday],
    );

    const counts = getSundayStaffingCounts(working, requirement);
    const { cashiers, operational } = counts;

    if (cashiers < requirement.minimumCashiers) {
      addPending(
        pending,
        `${dates[sunday]}: são necessários ${requirement.minimumCashiers} caixas, mas foram contabilizados ${cashiers}. Faltam ${requirement.minimumCashiers - cashiers}.`,
      );
    }

    if (operational < requirement.minimumOperational) {
      addPending(
        pending,
        `${dates[sunday]}: são necessários ${requirement.minimumOperational} operacionais, mas foram contabilizados ${operational}. Faltam ${requirement.minimumOperational - operational}.`,
      );
    }
  }

  // REGRAS INDIVIDUAIS E HISTÓRICO.
  for (const employee of employees) {
    const schedule = effective.actual.get(
      employee.employeeId,
    )!;

    for (let i = 0; i < dates.length; i++) {
      const date = dates[i];

      const rule = getSundayRule(employee, date);

      const fixedValue = getFixedSundayValue(
        employee.employeeId,
        date,
        fixedSundayWork,
      );

      if (rule === "MUST_OFF" && schedule[i]) {
        addPending(
          pending,
          `${employee.employeeName}: deveria folgar em ${date}, mas trabalhou.`,
        );
      }

      if (rule === "CANNOT_OFF" && !schedule[i]) {
        addPending(
          pending,
          `${employee.employeeName}: deveria trabalhar em ${date}, mas recebeu folga.`,
        );
      }

      if (
        fixedValue !== undefined &&
        rule === "MUST_OFF" &&
        fixedValue
      ) {
        addPending(
          pending,
          `${employee.employeeName}: o histórico de ${date} registra trabalho, mas existe uma regra atual MUST_OFF. O histórico foi preservado.`,
        );
      }

      if (
        fixedValue !== undefined &&
        rule === "CANNOT_OFF" &&
        !fixedValue
      ) {
        addPending(
          pending,
          `${employee.employeeName}: o histórico de ${date} registra folga, mas existe uma regra atual CANNOT_OFF. O histórico foi preservado.`,
        );
      }
    }
  }

  for (const employee of employees) {
    if (
      employee.gender === "WOMAN" &&
      employee.worksSunday &&
      employee.fixedDayOff === "SUNDAY"
    ) {
      addPending(
        pending,
        `${employee.employeeName}: a folga fixa de domingo foi priorizada; por isso, a alternância dominical feminina não pode ser aplicada simultaneamente.`,
      );
    }
  }

  for (const employee of employees) {
    if (employee.preferredDayOff !== "SUNDAY") continue;

    const schedule = effective.actual.get(
      employee.employeeId,
    ) ?? [];

    const workedDates = dates.filter(
      (_, index) => schedule[index],
    );

    if (workedDates.length > 0) {
      addPending(
        pending,
        `${employee.employeeName}: a preferência por folga no domingo não foi atendida em ${workedDates.join(", ")}.`,
      );
    }
  }

  // REGRAS MENSAIS DOS HOMENS.
  // Considera o histórico anterior somente quando o mês
  // está completamente representado.
  if (validateMonthlyMaleRule) {
    for (const man of men) {
      const schedule = effective.actual.get(
        man.employeeId,
      )!;

      const offCount = countMaleMonthlyDaysOff(
        man.employeeId,
        schedule,
        dates,
        fixedSundayWork,
      );

      if (offCount !== 1) {
        addPending(
          pending,
          `${man.employeeName}: deveria ter exatamente um domingo de folga no mês, considerando o histórico anterior, mas recebeu ${offCount}.`,
        );
      }
    }

    for (let sunday = 0; sunday < dates.length; sunday++) {
      const menOff = men.filter(
        (man) =>
          !effective.actual.get(man.employeeId)![sunday],
      );

      if (menOff.length > 1) {
        addPending(
          pending,
          `${dates[sunday]}: mais de um homem recebeu folga no mesmo domingo.`,
        );
      }
    }
  }

  // COBERTURAS.
  for (const item of effective.uncovered) {
    addPending(
      pending,
      `${item.covered.employeeName}: ficou sem cobertura em ${dates[item.sunday]}.`,
    );
  }

  return pending;
}

// =====================================================
// VALIDAÇÃO FINAL DA ALTERNÂNCIA
// =====================================================

function validateFemaleAlternation(
  employees: MonthlySundayEmployee[],
  schedules: Map<string, Schedule>,
  previousSundayWork: PreviousSundayWork,
): string[] {
  const errors: string[] = [];

  for (const employee of employees) {
    if (
      employee.gender !== "WOMAN" ||
      !employee.worksSunday ||
      employee.fixedDayOff === "SUNDAY"
    ) {
      continue;
    }

    const schedule = schedules.get(employee.employeeId);

    if (!schedule) {
      errors.push(
        `${employee.employeeName}: distribuição dominical não encontrada.`,
      );

      continue;
    }

    let previous =
      previousSundayWork[employee.employeeId];

    for (let index = 0; index < schedule.length; index++) {
      const works = schedule[index];

      if (
        previous !== undefined &&
        works === previous
      ) {
        errors.push(
          `${employee.employeeName}: alternância obrigatória descumprida no domingo de índice ${index + 1}.`,
        );
      }

      previous = works;
    }
  }

  return errors;
}

// =====================================================
// GERADOR PRINCIPAL
// =====================================================

export function generateMonthlySundays(
  employees: MonthlySundayEmployee[],
  sundayCount: number,
  coverageRelations: MonthlySundayCoverageRelation[] = [],
  previousSundayWork: PreviousSundayWork = {},
  sundayDates: string[] = [],
  staffingRequirement: MonthlySundayStaffingRequirement = {
    minimumCashiers: 0,
    minimumOperational: 0,
  },
  fixedSundayWork: FixedSundayWork = {},
  allMonthSundayDates: string[] = sundayDates,
  closedSundayDates: string[] = [],
): MonthlySundayGenerationResult {
  const failure = (
    message: string,
  ): MonthlySundayGenerationResult => ({
    success: false,
    assignments: [],
    errors: [message],
    pending: [],
    totalPenalty: 0,
  });

  // ===================================================
  // VALIDAÇÕES ESTRUTURAIS
  // ===================================================

  if (
    !Number.isInteger(sundayCount) ||
    sundayCount < 1
  ) {
    return failure("Quantidade de domingos inválida.");
  }

  if (employees.length === 0) {
    return failure(
      "Não existem funcionários para gerar a escala.",
    );
  }

  if (sundayDates.length !== sundayCount) {
    return failure(
      "A quantidade de datas de domingo não corresponde à quantidade informada.",
    );
  }

  if (
    !Number.isInteger(staffingRequirement.minimumCashiers) ||
    staffingRequirement.minimumCashiers < 0 ||
    !Number.isInteger(staffingRequirement.minimumOperational) ||
    staffingRequirement.minimumOperational < 0
  ) {
    return failure(
      "Configuração mínima de domingo inválida.",
    );
  }

  if (new Set(sundayDates).size !== sundayDates.length) {
    return failure(
      "Existem datas de domingo duplicadas.",
    );
  }

  for (const date of sundayDates) {
    if (!isValidDate(date) || !isSunday(date)) {
      return failure(
        `Data de domingo inválida: ${date}.`,
      );
    }
  }

  for (const date of [...allMonthSundayDates, ...closedSundayDates]) {
    if (!isValidDate(date) || !isSunday(date)) {
      return failure(
        `Data de domingo do calendário mensal inválida: ${date}.`,
      );
    }
  }

  if (
    new Set(allMonthSundayDates).size !== allMonthSundayDates.length ||
    new Set(closedSundayDates).size !== closedSundayDates.length ||
    closedSundayDates.some((date) => !allMonthSundayDates.includes(date)) ||
    sundayDates.some((date) => !allMonthSundayDates.includes(date)) ||
    sundayDates.some((date) => closedSundayDates.includes(date))
  ) {
    return failure(
      "As datas de domingos do mês, domingos abertos e domingos fechados são inconsistentes.",
    );
  }

  const employeeMap = new Map(
    employees.map((employee) => [
      employee.employeeId,
      employee,
    ]),
  );

  if (employeeMap.size !== employees.length) {
    return failure(
      "Existem funcionários duplicados na lista.",
    );
  }

  for (const employee of employees) {
    const datesSeen = new Set<string>();

    for (const rule of employee.dateOffRules ?? []) {
      const date = normalizeDate(rule.date);

      if (!isValidDate(date)) {
        return failure(
          `${employee.employeeName}: regra com data inválida (${date}).`,
        );
      }

      if (datesSeen.has(date)) {
        return failure(
          `${employee.employeeName}: existem regras duplicadas para ${date}.`,
        );
      }

      datesSeen.add(date);
    }

    if (
      employee.worksSunday &&
      employee.gender === null
    ) {
      return failure(
        `${employee.employeeName}: informe o gênero no cadastro.`,
      );
    }

    if (
      employee.worksSunday &&
      employee.role !== "CASHIER" &&
      employee.role !== "OPERATIONAL" &&
      employee.role !== "BOTH"
    ) {
      return failure(
        `${employee.employeeName}: informe o cargo para calcular a equipe mínima de domingo.`,
      );
    }
  }

  // VALIDAR HISTÓRICO FIXADO.
  const fixedHistoryErrors = validateFixedSundayWork(
    employees,
    fixedSundayWork,
    sundayDates,
  );

  if (fixedHistoryErrors.length > 0) {
    return {
      success: false,
      assignments: [],
      errors: fixedHistoryErrors,
      pending: [],
      totalPenalty: 0,
    };
  }

  // VALIDAR COBERTURAS.
  for (const relation of coverageRelations) {
    if (
      !employeeMap.has(relation.coveringEmployeeId) ||
      !employeeMap.has(relation.coveredEmployeeId) ||
      relation.coveringEmployeeId ===
        relation.coveredEmployeeId
    ) {
      return failure(
        "Existe uma relação de cobertura inválida.",
      );
    }
  }

  // ===================================================
  // COMPLETUDE MENSAL
  // ===================================================

  const validateMonthlyMaleRule = isCompleteMonth(
    allMonthSundayDates,
    sundayDates,
    closedSundayDates,
    fixedSundayWork,
  );

  // ===================================================
  // FUNCIONÁRIOS HOMENS
  // ===================================================

  const men = employees.filter(
    (employee) =>
      employee.worksSunday &&
      employee.gender === "MAN",
  );

  // ===================================================
  // OPÇÕES DE CADA FUNCIONÁRIO
  // ===================================================

  const optionsByEmployee = new Map<string, Schedule[]>();

  for (const employee of employees) {
    const options = createOptions(
      employee,
      sundayDates,
      fixedSundayWork,
      previousSundayWork,
    );

    if (options.length === 0) {
      return failure(
        `${employee.employeeName}: não foi possível encontrar uma distribuição compatível com o histórico, a alternância obrigatória ou as regras individuais.`,
      );
    }

    optionsByEmployee.set(
      employee.employeeId,
      options,
    );
  }

  // ===================================================
  // INICIALIZAÇÃO
  // ===================================================

  const schedules = new Map<string, Schedule>();

  for (const employee of employees) {
    const options = optionsByEmployee.get(
      employee.employeeId,
    )!;

    let bestOption = options[0];
    let bestViolations = Infinity;

    for (const option of options) {
      const violations = getRuleViolations(
        employee,
        option,
        sundayDates,
      );

      if (violations < bestViolations) {
        bestViolations = violations;
        bestOption = option;
      }
    }

    schedules.set(
      employee.employeeId,
      [...bestOption],
    );
  }

  let current = scoreSchedules(
    employees,
    men,
    sundayDates,
    schedules,
    coverageRelations,
    previousSundayWork,
    staffingRequirement,
    fixedSundayWork,
    validateMonthlyMaleRule,
  );

  let exploredOptions = 0;
  let improved = true;
  let passes = 0;

  // ===================================================
  // OTIMIZAÇÃO PROGRESSIVA
  // ===================================================

  while (
    improved &&
    passes < MAX_OPTIMIZATION_PASSES
  ) {
    improved = false;
    passes++;

    for (const employee of employees) {
      const options = optionsByEmployee.get(
        employee.employeeId,
      )!;

      const original = schedules.get(
        employee.employeeId,
      )!;

      let bestOption = original;
      let bestResult = current;

      for (const option of options) {
        exploredOptions++;

        schedules.set(
          employee.employeeId,
          option,
        );

        const candidate = scoreSchedules(
          employees,
          men,
          sundayDates,
          schedules,
          coverageRelations,
          previousSundayWork,
          staffingRequirement,
          fixedSundayWork,
          validateMonthlyMaleRule,
        );

        if (
          compareScores(
            candidate.score,
            bestResult.score,
          ) < 0
        ) {
          bestResult = candidate;
          bestOption = [...option];
        }
      }

      schedules.set(
        employee.employeeId,
        bestOption,
      );

      if (
        compareScores(
          bestResult.score,
          current.score,
        ) < 0
      ) {
        current = scoreSchedules(
          employees,
          men,
          sundayDates,
          schedules,
          coverageRelations,
          previousSundayWork,
          staffingRequirement,
          fixedSundayWork,
          validateMonthlyMaleRule,
        );

        improved = true;
      } else {
        schedules.set(
          employee.employeeId,
          original,
        );
      }
    }
  }

  // ===================================================
  // RESULTADO FINAL
  // ===================================================

  const finalResult = scoreSchedules(
    employees,
    men,
    sundayDates,
    schedules,
    coverageRelations,
    previousSundayWork,
    staffingRequirement,
    fixedSundayWork,
    validateMonthlyMaleRule,
  );

  const pending = generatePending(
    employees,
    men,
    sundayDates,
    finalResult.effective,
    staffingRequirement,
    fixedSundayWork,
    validateMonthlyMaleRule,
  );

  const assignments: MonthlySundayAssignment[] =
    employees.map((employee) => {
      const regular =
        schedules.get(employee.employeeId) ??
        Array(sundayCount).fill(false);

      const actual =
        finalResult.effective.actual.get(
          employee.employeeId,
        ) ?? [...regular];

      const coverage =
        finalResult.effective.coverage.get(
          employee.employeeId,
        ) ?? Array(sundayCount).fill(false);

      const worked = countWorked(actual);

      return {
        employeeId: employee.employeeId,
        employeeName: employee.employeeName,
        gender: employee.gender,
        regularSundaySchedule: [...regular],
        coverageSundays: [...coverage],
        sundaySchedule: [...actual],
        sundaysWorked: worked,
        sundaysOff: sundayCount - worked,
      };
    });

  // VALIDAÇÃO FINAL DA ALTERNÂNCIA FEMININA.
  const alternationErrors = validateFemaleAlternation(
    employees,
    finalResult.effective.actual,
    previousSundayWork,
  );

  if (assignments.length !== employees.length) {
    return {
      success: false,
      assignments,
      errors: [
        "A quantidade de atribuições dominicais não corresponde à quantidade de funcionários.",
      ],
      pending: [...new Set(pending)],
      totalPenalty: scoreToPenalty(finalResult.score),
    };
  }

  // ===================================================
  // VALIDAÇÕES OBRIGATÓRIAS
  // ===================================================

  const mandatorySundayErrors = [...alternationErrors];

  for (const employee of employees) {
    const effectiveSchedule =
      finalResult.effective.actual.get(employee.employeeId) ?? [];

    if (!employee.worksSunday) {
      if (effectiveSchedule.some(Boolean)) {
        mandatorySundayErrors.push(
          `${employee.employeeName}: está cadastrado para não trabalhar aos domingos, mas recebeu domingo de trabalho.`,
        );
      }

      continue;
    }

    // A quantidade mensal de folgas só é validada
    // quando o histórico e a geração cobrem o mês inteiro.
    if (
      employee.gender === "MAN" &&
      validateMonthlyMaleRule
    ) {
      const daysOff = countMaleMonthlyDaysOff(
        employee.employeeId,
        effectiveSchedule,
        sundayDates,
        fixedSundayWork,
      );

      if (daysOff !== 1) {
        mandatorySundayErrors.push(
          `${employee.employeeName}: deve ter exatamente um domingo de folga no mês, considerando o histórico anterior. Foram encontrados ${daysOff}.`,
        );
      }
    }
  }

  // COBERTURA MÍNIMA DE CAIXAS E OPERACIONAIS.
  for (let index = 0; index < sundayDates.length; index++) {
    const working = employees.filter(
      (employee) =>
        finalResult.effective.actual.get(employee.employeeId)?.[index],
    );

    const cashiers = working.filter(
      (employee) =>
        employee.role === "CASHIER" ||
        employee.role === "BOTH",
    ).length;

    const operational = working.filter(
      (employee) =>
        employee.role === "OPERATIONAL" ||
        employee.role === "BOTH",
    ).length;

    if (cashiers < staffingRequirement.minimumCashiers) {
      mandatorySundayErrors.push(
        `${sundayDates[index]}: mínimo de ${staffingRequirement.minimumCashiers} caixas não atendido (foram escalados ${cashiers}).`,
      );
    }

    if (operational < staffingRequirement.minimumOperational) {
      mandatorySundayErrors.push(
        `${sundayDates[index]}: mínimo de ${staffingRequirement.minimumOperational} operacionais não atendido (foram escalados ${operational}).`,
      );
    }
  }

  if (mandatorySundayErrors.length > 0) {
    return {
      success: false,
      assignments,
      errors: [...new Set(mandatorySundayErrors)],
      pending: [...new Set(pending)],
      totalPenalty: scoreToPenalty(finalResult.score),
    };
  }

  if (
    passes >= MAX_OPTIMIZATION_PASSES &&
    improved
  ) {
    addPending(
      pending,
      "A otimização atingiu o limite de rodadas. Foi mantida a melhor distribuição encontrada.",
    );
  }

  if (exploredOptions === 0) {
    addPending(
      pending,
      "A otimização não avaliou alternativas adicionais.",
    );
  }

  return {
    success: true,
    assignments,
    errors: [],
    pending: [...new Set(pending)],
    totalPenalty: scoreToPenalty(finalResult.score),
  };
}
