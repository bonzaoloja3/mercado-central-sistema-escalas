
import type { Weekday } from "./weekly-days-off.rules.js";

export type GeneratorWorkRegime = "SIX_BY_ONE" | "FIVE_BY_TWO";

export interface WeeklyOffEmployee {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN" | null;
  workRegime: GeneratorWorkRegime;
  role: "CASHIER" | "OPERATIONAL" | "BOTH";
  daysNotOff: Weekday[];
  fixedDayOff: Weekday | null;
  preferredDayOff: Weekday | null;
  worksThisSunday: boolean;
  cannotHaveDayOffWith: string[];
  mustOffDays?: Weekday[];
  cannotOffDays?: Weekday[];
  coversBothPeriods?: boolean;
}

export interface WeeklyOffCoverageRelation {
  coveringEmployeeId: string;
  coveredEmployeeId: string;
}

export interface WeeklyOffStaffingRequirement {
  day: Weekday;
  role: "CASHIER" | "OPERATIONAL" | "BOTH";
  minimum: number;
}

export interface WeeklyOffOptions {
  closedDays?: Weekday[];
  additionalDaysOff?: number;
  sundayClosed?: boolean;
  staffingRequirements?: WeeklyOffStaffingRequirement[];
}

export interface WeeklyOffAssignment {
  employeeId: string;
  employeeName: string;
  daysOff: Weekday[];
  preferenceMet: boolean | null;
}

export interface WeeklyOffGenerationResult {
  success: boolean;
  assignments: WeeklyOffAssignment[];
  errors: string[];
  pending: string[];
  totalPenalty: number;
  exploredSolutions: number;
}

interface CandidateOption {
  days: Weekday[];
  penalty: number;
}

const WEEKDAYS: Weekday[] = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

const WEEKDAY_ORDER: Weekday[] = [
  ...WEEKDAYS,
  "SUNDAY",
];

const PENALTIES = {
  MUST_OFF: 10000,
  CANNOT_OFF: 9000,
  DAYS_NOT_OFF: 8500,
  SUNDAY_RULE: 10000,
  WRONG_QUANTITY: 10000,
  FIXED_DAY_OFF: 5000,
  COVERAGE: 6000,
  EMPLOYEE_CONFLICT: 6000,
  MEN_SAME_DAY: 7000,
  PREFERRED_DAY_OFF: 500,
} as const;

const MAX_SEARCH_NODES = 100000;

function combinations(
  days: Weekday[],
  quantity: number,
): Weekday[][] {
  if (quantity < 0 || quantity > days.length) {
    return [];
  }

  if (quantity === 0) {
    return [[]];
  }

  const result: Weekday[][] = [];

  function build(
    start: number,
    selected: Weekday[],
  ): void {
    if (selected.length === quantity) {
      result.push([...selected]);
      return;
    }

    for (let index = start; index < days.length; index++) {
      selected.push(days[index]);
      build(index + 1, selected);
      selected.pop();
    }
  }

  build(0, []);

  return result;
}

function uniqueDays(days: Weekday[]): Weekday[] {
  return [...new Set(days)];
}

function sortDays(days: Weekday[]): Weekday[] {
  return [...days].sort(
    (a, b) =>
      WEEKDAY_ORDER.indexOf(a) -
      WEEKDAY_ORDER.indexOf(b),
  );
}

function hasDay(
  days: Weekday[],
  day: Weekday,
): boolean {
  return days.includes(day);
}

function hasSharedDayOff(
  first: Weekday[],
  second: Weekday[],
): boolean {
  return first.some((day) => second.includes(day));
}

function getRequiredDaysOff(
  employee: WeeklyOffEmployee,
): number {
  return employee.workRegime === "SIX_BY_ONE" ? 1 : 2;
}

// =====================================================
// GERAR OPÇÕES POSSÍVEIS PARA CADA FUNCIONÁRIO
// =====================================================

function getEmployeeOptions(
  employee: WeeklyOffEmployee,
  options: WeeklyOffOptions,
): CandidateOption[] {
  const closedDays = new Set<Weekday>(
    options.closedDays ?? [],
  );

  const sundayClosed =
    options.sundayClosed ??
    closedDays.has("SUNDAY");

  const requiredDaysOff = getRequiredDaysOff(employee);

  const sundayIsIndividualOff =
    !sundayClosed && !employee.worksThisSunday;

  const weekdayQuantity =
    options.additionalDaysOff ??
    (
      requiredDaysOff -
      (sundayIsIndividualOff ? 1 : 0)
    );

  const availableDays = WEEKDAYS.filter(
    (day) => !closedDays.has(day),
  );

  const actualWeekdayQuantity = Math.min(
    weekdayQuantity,
    availableDays.length,
  );

  const combinationsList = combinations(
    availableDays,
    actualWeekdayQuantity,
  );

  const candidates: CandidateOption[] =
    combinationsList.map((weekdays) => {
      const days = [
        ...weekdays,
        ...(sundayIsIndividualOff ? ["SUNDAY" as const] : []),
      ];

      let penalty = 0;

      const expectedIndividualDays =
        options.additionalDaysOff ??
        requiredDaysOff;

      if (days.length !== expectedIndividualDays) {
        penalty +=
          Math.abs(days.length - expectedIndividualDays) *
          PENALTIES.WRONG_QUANTITY;
      }

      for (const day of uniqueDays(employee.mustOffDays ?? [])) {
        if (closedDays.has(day)) continue;

        if (!hasDay(days, day)) {
          penalty += PENALTIES.MUST_OFF;
        }
      }

      for (const day of uniqueDays(employee.cannotOffDays ?? [])) {
        if (closedDays.has(day)) continue;

        if (hasDay(days, day)) {
          penalty += PENALTIES.CANNOT_OFF;
        }
      }

      for (const day of uniqueDays(employee.daysNotOff ?? [])) {
        if (closedDays.has(day)) continue;

        if (hasDay(days, day)) {
          penalty += PENALTIES.DAYS_NOT_OFF;
        }
      }

      if (
        !sundayClosed &&
        employee.worksThisSunday &&
        (employee.mustOffDays ?? []).includes("SUNDAY")
      ) {
        penalty += PENALTIES.SUNDAY_RULE;
      }

      if (
        !sundayClosed &&
        !employee.worksThisSunday &&
        (employee.cannotOffDays ?? []).includes("SUNDAY")
      ) {
        penalty += PENALTIES.SUNDAY_RULE;
      }

      if (
        employee.fixedDayOff &&
        !closedDays.has(employee.fixedDayOff) &&
        !hasDay(days, employee.fixedDayOff)
      ) {
        penalty += PENALTIES.FIXED_DAY_OFF;
      }

      if (
        employee.preferredDayOff &&
        !hasDay(days, employee.preferredDayOff)
      ) {
        penalty += PENALTIES.PREFERRED_DAY_OFF;
      }

      return {
        days: sortDays(days),
        penalty,
      };
    });

  return candidates;
}

// =====================================================
// PONTUAÇÃO ENTRE FUNCIONÁRIOS
// =====================================================

function getPairPenalty(
  employee: WeeklyOffEmployee,
  option: CandidateOption,
  otherEmployee: WeeklyOffEmployee,
  otherOption: CandidateOption,
  coveragePartners: Map<string, Set<string>>,
  conflictPartners: Map<string, Set<string>>,
): number {
  if (!hasSharedDayOff(option.days, otherOption.days)) {
    return 0;
  }

  let penalty = 0;

  // Dois homens folgando juntos continua sendo uma situação
  // que o gerador tenta evitar, mas não é uma regra obrigatória.
  // Por isso, permanece apenas como preferência de distribuição.
  if (
    employee.gender === "MAN" &&
    otherEmployee.gender === "MAN"
  ) {
    penalty += PENALTIES.MEN_SAME_DAY;
  }

  if (
    coveragePartners
      .get(employee.employeeId)
      ?.has(otherEmployee.employeeId)
  ) {
    penalty += PENALTIES.COVERAGE;
  }

  if (
    conflictPartners
      .get(employee.employeeId)
      ?.has(otherEmployee.employeeId)
  ) {
    penalty += PENALTIES.EMPLOYEE_CONFLICT;
  }

  return penalty;
}

// =====================================================
// REGISTRAR PENDÊNCIAS DE UM FUNCIONÁRIO
// =====================================================

function getEmployeePending(
  employee: WeeklyOffEmployee,
  daysOff: Weekday[],
  options: WeeklyOffOptions,
): string[] {
  const pending: string[] = [];

  const closedDays = new Set<Weekday>(
    options.closedDays ?? [],
  );

  const sundayClosed =
    options.sundayClosed ??
    closedDays.has("SUNDAY");

  const requiredDaysOff = getRequiredDaysOff(employee);

  const sundayIsIndividualOff =
    !sundayClosed && !employee.worksThisSunday;

  const expectedWeekdayQuantity =
    options.additionalDaysOff ??
    (
      requiredDaysOff -
      (sundayIsIndividualOff ? 1 : 0)
    );

  const expectedTotal =
    options.additionalDaysOff ??
    requiredDaysOff;

  const individualDays = daysOff.filter(
    (day) => !closedDays.has(day),
  );

  if (individualDays.length !== expectedTotal) {
    pending.push(
      `${employee.employeeName}: deveria ter ${expectedTotal} folga(s) individual(is), mas recebeu ${individualDays.length}.`,
    );
  }

  for (const day of uniqueDays(employee.mustOffDays ?? [])) {
    if (closedDays.has(day)) continue;

    if (!hasDay(daysOff, day)) {
      pending.push(
        `${employee.employeeName}: não foi possível respeitar a folga obrigatória de ${day}.`,
      );
    }
  }

  for (const day of uniqueDays(employee.cannotOffDays ?? [])) {
    if (closedDays.has(day)) continue;

    if (hasDay(daysOff, day)) {
      pending.push(
        `${employee.employeeName}: recebeu folga em ${day}, embora precisasse trabalhar.`,
      );
    }
  }

  for (const day of uniqueDays(employee.daysNotOff ?? [])) {
    if (closedDays.has(day)) continue;

    if (hasDay(daysOff, day)) {
      pending.push(
        `${employee.employeeName}: recebeu folga em ${day}, que está configurado como dia de trabalho obrigatório.`,
      );
    }
  }

  if (
    !sundayClosed &&
    employee.worksThisSunday &&
    (employee.mustOffDays ?? []).includes("SUNDAY")
  ) {
    pending.push(
      `${employee.employeeName}: a folga obrigatória de domingo conflita com a distribuição mensal, que determinou trabalho.`,
    );
  }

  if (
    !sundayClosed &&
    !employee.worksThisSunday &&
    (employee.cannotOffDays ?? []).includes("SUNDAY")
  ) {
    pending.push(
      `${employee.employeeName}: a regra exige trabalho no domingo, mas a distribuição mensal determinou folga.`,
    );
  }

  if (
    employee.fixedDayOff &&
    !closedDays.has(employee.fixedDayOff) &&
    !hasDay(daysOff, employee.fixedDayOff)
  ) {
    pending.push(
      `${employee.employeeName}: não foi possível respeitar a folga fixa de ${employee.fixedDayOff}.`,
    );
  }

  if (
    employee.preferredDayOff &&
    !hasDay(daysOff, employee.preferredDayOff)
  ) {
    pending.push(
      `${employee.employeeName}: preferência por ${employee.preferredDayOff} não atendida.`,
    );
  }

  if (
    expectedWeekdayQuantity >
    WEEKDAYS.filter((day) => !closedDays.has(day)).length
  ) {
    pending.push(
      `${employee.employeeName}: não existem dias úteis suficientes para conceder todas as folgas individuais solicitadas.`,
    );
  }

  return pending;
}

// =====================================================
// GERADOR PRINCIPAL
// =====================================================

export function generateWeeklyDaysOff(
  employees: WeeklyOffEmployee[],
  coverageRelations: WeeklyOffCoverageRelation[] = [],
  options: WeeklyOffOptions = {},
): WeeklyOffGenerationResult {
  if (employees.length === 0) {
    return {
      success: false,
      assignments: [],
      errors: [
        "Nenhum funcionário foi informado para gerar a semana.",
      ],
      pending: [],
      totalPenalty: 0,
      exploredSolutions: 0,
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
        "Existem funcionários duplicados na solicitação.",
      ],
      pending: [],
      totalPenalty: 0,
      exploredSolutions: 0,
    };
  }

  const closedDays = new Set<Weekday>(
    options.closedDays ?? [],
  );

  const sundayClosed =
    options.sundayClosed ??
    closedDays.has("SUNDAY");

  const additionalDaysOff =
    options.additionalDaysOff;

  if (
    additionalDaysOff !== undefined &&
    (
      !Number.isInteger(additionalDaysOff) ||
      additionalDaysOff < 0 ||
      additionalDaysOff > 6
    )
  ) {
    return {
      success: false,
      assignments: [],
      errors: [
        "A quantidade de folgas individuais deve ser um número inteiro entre 0 e 6.",
      ],
      pending: [],
      totalPenalty: 0,
      exploredSolutions: 0,
    };
  }

  const employeesById = new Map(
    employees.map((employee) => [
      employee.employeeId,
      employee,
    ]),
  );

  const pending: string[] = [];

  // =====================================================
  // 1. VALIDAR RELAÇÕES DE COBERTURA
  // =====================================================

  const coveragePartners = new Map<string, Set<string>>();

  for (const relation of coverageRelations) {
    if (
      relation.coveringEmployeeId ===
      relation.coveredEmployeeId
    ) {
      pending.push(
        `Relação de cobertura inválida: funcionário ${relation.coveringEmployeeId} está configurado para cobrir a si mesmo.`,
      );
      continue;
    }

    if (
      !employeesById.has(relation.coveringEmployeeId) ||
      !employeesById.has(relation.coveredEmployeeId)
    ) {
      pending.push(
        "Relação de cobertura não aplicada porque um dos funcionários não está ativo ou não foi encontrado.",
      );
      continue;
    }

    if (!coveragePartners.has(relation.coveringEmployeeId)) {
      coveragePartners.set(
        relation.coveringEmployeeId,
        new Set(),
      );
    }

    if (!coveragePartners.has(relation.coveredEmployeeId)) {
      coveragePartners.set(
        relation.coveredEmployeeId,
        new Set(),
      );
    }

    coveragePartners
      .get(relation.coveringEmployeeId)!
      .add(relation.coveredEmployeeId);

    coveragePartners
      .get(relation.coveredEmployeeId)!
      .add(relation.coveringEmployeeId);
  }

  // =====================================================
  // 2. INCOMPATIBILIDADES ENTRE FUNCIONÁRIOS
  // =====================================================

  const conflictPartners = new Map<string, Set<string>>();

  for (const employee of employees) {
    for (const conflictingId of
      employee.cannotHaveDayOffWith ?? []) {
      if (conflictingId === employee.employeeId) {
        pending.push(
          `${employee.employeeName}: incompatibilidade cadastrada consigo mesmo.`,
        );
        continue;
      }

      if (!employeesById.has(conflictingId)) {
        pending.push(
          `${employee.employeeName}: funcionário incompatível ${conflictingId} não foi encontrado.`,
        );
        continue;
      }

      if (!conflictPartners.has(employee.employeeId)) {
        conflictPartners.set(
          employee.employeeId,
          new Set(),
        );
      }

      if (!conflictPartners.has(conflictingId)) {
        conflictPartners.set(
          conflictingId,
          new Set(),
        );
      }

      conflictPartners
        .get(employee.employeeId)!
        .add(conflictingId);

      conflictPartners
        .get(conflictingId)!
        .add(employee.employeeId);
    }
  }

  // =====================================================
  // 3. PREPARAR OPÇÕES DE CADA FUNCIONÁRIO
  // =====================================================

  const optionsByEmployee = new Map<
    string,
    CandidateOption[]
  >();

  for (const employee of employees) {
    const generatedOptions = getEmployeeOptions(
      employee,
      {
        ...options,
        sundayClosed,
      },
    );

    const employeeOptions =
      employee.fixedDayOff &&
      !closedDays.has(employee.fixedDayOff)
        ? generatedOptions.filter((option) =>
            hasDay(option.days, employee.fixedDayOff!),
          )
        : generatedOptions;

    if (employeeOptions.length === 0) {
      const fallbackOptions = generatedOptions.length > 0
        ? generatedOptions
        : [{
            days: [] as Weekday[],
            penalty:
              PENALTIES.WRONG_QUANTITY *
              getRequiredDaysOff(employee),
          }];

      optionsByEmployee.set(
        employee.employeeId,
        fallbackOptions,
      );

      pending.push(
        employee.fixedDayOff && !closedDays.has(employee.fixedDayOff)
          ? `${employee.employeeName}: não foi possível respeitar a folga fixa de ${employee.fixedDayOff}; foi escolhida a melhor alternativa disponível.`
          : `${employee.employeeName}: não existem dias disponíveis para a quantidade de folgas solicitada; a escala será gerada com a melhor alternativa possível.`,
      );

      continue;
    }

    optionsByEmployee.set(
      employee.employeeId,
      employeeOptions,
    );
  }

  // =====================================================
  // 4. ORDENAR FUNCIONÁRIOS
  // =====================================================

  const orderedEmployees = [...employees].sort((a, b) => {
    const aOptions =
      optionsByEmployee.get(a.employeeId)?.length ?? 0;

    const bOptions =
      optionsByEmployee.get(b.employeeId)?.length ?? 0;

    if (aOptions !== bOptions) {
      return aOptions - bOptions;
    }

    if (a.gender === "MAN" && b.gender !== "MAN") {
      return -1;
    }

    if (a.gender !== "MAN" && b.gender === "MAN") {
      return 1;
    }

    const aRestrictions =
      (coveragePartners.get(a.employeeId)?.size ?? 0) +
      (conflictPartners.get(a.employeeId)?.size ?? 0);

    const bRestrictions =
      (coveragePartners.get(b.employeeId)?.size ?? 0) +
      (conflictPartners.get(b.employeeId)?.size ?? 0);

    return bRestrictions - aRestrictions;
  });

  // =====================================================
  // 5. BUSCAR A MELHOR DISTRIBUIÇÃO POSSÍVEL
  // =====================================================

  const selectedOptions = new Map<
    string,
    CandidateOption
  >();

  let bestOptions = new Map<
    string,
    CandidateOption
  >();

  let bestPenalty = Number.POSITIVE_INFINITY;
  let exploredSolutions = 0;
  let exploredNodes = 0;
  let staffingRejectedSolutions = 0;

  function getStaffingWeight(
    employee: WeeklyOffEmployee,
  ): number {
    return employee.coversBothPeriods ? 2 : 1;
  }

  function satisfiesStaffingRequirements(): boolean {
    for (const requirement of options.staffingRequirements ?? []) {
      if (closedDays.has(requirement.day)) continue;

      const workingCount = employees.reduce(
        (total, employee) => {
          if (employee.role !== requirement.role && employee.role !== "BOTH") {
            return total;
          }

          const selected = selectedOptions.get(
            employee.employeeId,
          );

          if (selected?.days.includes(requirement.day)) {
            return total;
          }

          return total + getStaffingWeight(employee);
        },
        0,
      );

      if (workingCount < requirement.minimum) {
        return false;
      }
    }

    return true;
  }

  function canStillSatisfyStaffingRequirements(
    nextIndex: number,
  ): boolean {
    const unassignedIds = new Set(
      orderedEmployees
        .slice(nextIndex)
        .map((employee) => employee.employeeId),
    );

    for (const requirement of options.staffingRequirements ?? []) {
      if (closedDays.has(requirement.day)) continue;

      let possibleCoverage = 0;

      for (const employee of employees) {
        if (employee.role !== requirement.role && employee.role !== "BOTH") {
          continue;
        }

        const selected = selectedOptions.get(
          employee.employeeId,
        );

        if (selected) {
          if (!selected.days.includes(requirement.day)) {
            possibleCoverage += getStaffingWeight(employee);
          }

          continue;
        }

        if (!unassignedIds.has(employee.employeeId)) {
          continue;
        }

        const hasWorkingOption = (
          optionsByEmployee.get(employee.employeeId) ?? []
        ).some(
          (option) => !option.days.includes(requirement.day),
        );

        if (hasWorkingOption) {
          possibleCoverage += getStaffingWeight(employee);
        }
      }

      if (possibleCoverage < requirement.minimum) {
        return false;
      }
    }

    return true;
  }

  function search(
    index: number,
    currentPenalty: number,
  ): void {
    if (exploredNodes >= MAX_SEARCH_NODES) {
      return;
    }

    exploredNodes++;

    if (!canStillSatisfyStaffingRequirements(index)) {
      staffingRejectedSolutions++;
      return;
    }

    if (currentPenalty >= bestPenalty) {
      return;
    }

    if (index >= orderedEmployees.length) {
      if (!satisfiesStaffingRequirements()) {
        staffingRejectedSolutions++;
        return;
      }

      exploredSolutions++;

      bestPenalty = currentPenalty;
      bestOptions = new Map(selectedOptions);

      return;
    }

    const employee = orderedEmployees[index];

    const employeeOptions = [
      ...(optionsByEmployee.get(employee.employeeId) ?? []),
    ];

    if (employeeOptions.length === 0) {
      const emptyOption: CandidateOption = {
        days: [],
        penalty:
          PENALTIES.WRONG_QUANTITY *
          getRequiredDaysOff(employee),
      };

      selectedOptions.set(
        employee.employeeId,
        emptyOption,
      );

      search(
        index + 1,
        currentPenalty + emptyOption.penalty,
      );

      selectedOptions.delete(employee.employeeId);

      return;
    }

    employeeOptions.sort(
      (a, b) => a.penalty - b.penalty,
    );

    for (const option of employeeOptions) {
      if (exploredNodes >= MAX_SEARCH_NODES) {
        break;
      }

      let pairPenalty = 0;

      for (const [otherEmployeeId, otherOption] of selectedOptions) {
        const otherEmployee = employeesById.get(otherEmployeeId);

        if (!otherEmployee) {
          continue;
        }

        pairPenalty += getPairPenalty(
          employee,
          option,
          otherEmployee,
          otherOption,
          coveragePartners,
          conflictPartners,
        );
      }

      const nextPenalty =
        currentPenalty +
        option.penalty +
        pairPenalty;

      if (nextPenalty >= bestPenalty) {
        continue;
      }

      selectedOptions.set(employee.employeeId, option);

      search(index + 1, nextPenalty);

      selectedOptions.delete(employee.employeeId);
    }
  }

  search(0, 0);

  if (bestOptions.size === 0) {
    if (staffingRejectedSolutions > 0 && options.staffingRequirements?.length) {
      const fallback = generateWeeklyDaysOff(
        employees,
        coverageRelations,
        { ...options, staffingRequirements: undefined },
      );

      if (fallback.success) {
        return {
          ...fallback,
          pending: [...new Set([
            ...fallback.pending,
            "Não foi possível cumprir simultaneamente a distribuição de folgas e os mínimos de caixas/operacionais. A melhor distribuição de folgas foi gerada; confira as pendências de cobertura.",
          ])],
        };
      }
    }

    const bestEffortAssignments: WeeklyOffAssignment[] = employees.map((employee) => {
      const candidate = optionsByEmployee.get(employee.employeeId)?.[0];
      const days = candidate?.days ?? [];

      return {
        employeeId: employee.employeeId,
        employeeName: employee.employeeName,
        daysOff: sortDays(uniqueDays(days).filter((day) => !closedDays.has(day))),
        preferenceMet: employee.preferredDayOff
          ? days.includes(employee.preferredDayOff)
          : null,
      };
    });

    const bestEffortWarnings = employees.flatMap((employee) => {
      const selected = bestEffortAssignments.find((item) => item.employeeId === employee.employeeId);

      return selected
        ? getEmployeePending(employee, selected.daysOff, options)
        : [];
    });

    return {
      success: true,
      assignments: bestEffortAssignments,
      errors: [],
      pending: [...new Set([
        ...pending,
        ...bestEffortWarnings,
        "Não foi encontrada uma combinação que cumpra todas as regras coletivas. Foi gerada uma escala de melhor esforço; revise as pendências antes de publicar.",
      ])],
      totalPenalty: 0,
      exploredSolutions,
    };
  }

  // =====================================================
  // 6. GARANTIR RESULTADO PARA TODOS
  // =====================================================

  const finalOptions = new Map<
    string,
    CandidateOption
  >();

  for (const employee of employees) {
    const selected = bestOptions.get(employee.employeeId);

    if (selected) {
      finalOptions.set(employee.employeeId, selected);
      continue;
    }

    const fallback =
      optionsByEmployee.get(employee.employeeId)?.[0];

    finalOptions.set(
      employee.employeeId,
      fallback ?? {
        days: [],
        penalty:
          PENALTIES.WRONG_QUANTITY *
          getRequiredDaysOff(employee),
      },
    );
  }

  // =====================================================
  // 7. MONTAR ATRIBUIÇÕES
  // =====================================================

  const assignments: WeeklyOffAssignment[] = employees.map(
    (employee) => {
      const selected =
        finalOptions.get(employee.employeeId);

      const selectedDays = selected?.days ?? [];

      const individualDaysOff = selectedDays.filter(
        (day) => !closedDays.has(day),
      );

      return {
        employeeId: employee.employeeId,
        employeeName: employee.employeeName,
        daysOff: sortDays(individualDaysOff),
        preferenceMet: employee.preferredDayOff
          ? individualDaysOff.includes(
              employee.preferredDayOff,
            )
          : null,
      };
    },
  );

  // =====================================================
  // 8. IDENTIFICAR PENDÊNCIAS INDIVIDUAIS
  // =====================================================

  for (const employee of employees) {
    const assignment = assignments.find(
      (item) => item.employeeId === employee.employeeId,
    );

    if (!assignment) continue;

    pending.push(
      ...getEmployeePending(
        employee,
        assignment.daysOff,
        {
          ...options,
          sundayClosed,
        },
      ),
    );
  }

  // =====================================================
  // 9. IDENTIFICAR CONFLITOS ENTRE FUNCIONÁRIOS
  // =====================================================

  for (
    let firstIndex = 0;
    firstIndex < employees.length;
    firstIndex++
  ) {
    const first = employees[firstIndex];

    const firstAssignment = assignments.find(
      (item) => item.employeeId === first.employeeId,
    );

    if (!firstAssignment) continue;

    for (
      let secondIndex = firstIndex + 1;
      secondIndex < employees.length;
      secondIndex++
    ) {
      const second = employees[secondIndex];

      const secondAssignment = assignments.find(
        (item) => item.employeeId === second.employeeId,
      );

      if (!secondAssignment) continue;

      const sharedDays = firstAssignment.daysOff.filter(
        (day) => secondAssignment.daysOff.includes(day),
      );

      if (sharedDays.length === 0) continue;

      // A coincidência de folga entre dois homens não gera
      // pendência, pois essa condição não é uma regra obrigatória.

      if (
        coveragePartners
          .get(first.employeeId)
          ?.has(second.employeeId)
      ) {
        pending.push(
          `${first.employeeName} e ${second.employeeName}: folgam juntos em ${sharedDays.join(", ")}, prejudicando a relação de cobertura.`,
        );
      }

      if (
        conflictPartners
          .get(first.employeeId)
          ?.has(second.employeeId)
      ) {
        pending.push(
          `${first.employeeName} e ${second.employeeName}: folgam juntos em ${sharedDays.join(", ")}, apesar da incompatibilidade cadastrada.`,
        );
      }
    }
  }

  // =====================================================
  // 10. RESULTADO FINAL
  // =====================================================

  const uniquePending = [...new Set(pending)];

  return {
    success: true,
    assignments,
    errors: [],
    pending: uniquePending,
    totalPenalty:
      Number.isFinite(bestPenalty)
        ? bestPenalty
        : 0,
    exploredSolutions,
  };
}
