/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida regras específicas de funcionários homens sobre dias de trabalho/folga e domingos.
- CONDICIONAL: considera somente entradas válidas e funcionários classificados como homens.
- Retorna validação; não persiste nem bloqueia diretamente uma escala.
*/


export type MenShift = "OPENING" | "CLOSING";

export type ScheduleStatus = "WORK" | "DAY_OFF";

export interface ManEmployee {
  id: string;
  name: string;
  gender: "MAN" | "WOMAN" | null;
  active: boolean;
}

export interface MenScheduleEntry {
  employeeId: string;
  date: string; // Formato: YYYY-MM-DD
  status: ScheduleStatus;
  shift?: MenShift;
}

export interface RuleResult {
  ruleCode: string;
  passed: boolean;
  message: string;
}

function isSunday(date: string): boolean {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 0;
}

function isValidDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;

  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));

  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Valida as regras específicas dos homens.
 *
 * IMPORTANTE:
 * A escala enviada deve conter todos os dias do mês
 * que será validado.
 */
export function validateMenRules(
  employees: ManEmployee[],
  schedule: MenScheduleEntry[],
  year: number,
  month: number
): RuleResult[] {
  const results: RuleResult[] = [];

  const men = employees.filter(
    (employee) =>
      employee.active && employee.gender === "MAN"
  );

  const menIds = new Set(men.map((man) => man.id));

  const monthlySchedule = schedule.filter((entry) => {
    if (!isValidDate(entry.date)) return false;

    const [entryYear, entryMonth] = entry.date
      .split("-")
      .map(Number);

    return entryYear === year && entryMonth === month;
  });

  const menSchedule = monthlySchedule.filter((entry) =>
    menIds.has(entry.employeeId)
  );

  // HOM-001: Cada homem deve ter exatamente
  // um domingo de folga por mês.
  let sundayDaysOffValid = true;

  for (const man of men) {
    const sundayDaysOff = menSchedule.filter(
      (entry) =>
        entry.employeeId === man.id &&
        entry.status === "DAY_OFF" &&
        isSunday(entry.date)
    );

    if (sundayDaysOff.length !== 1) {
      sundayDaysOffValid = false;

      results.push({
        ruleCode: "HOM-001",
        passed: false,
        message:
          `${man.name} possui ${sundayDaysOff.length} ` +
          `domingos de folga. O permitido é exatamente 1.`
      });
    }
  }

  if (sundayDaysOffValid) {
    results.push({
      ruleCode: "HOM-001",
      passed: true,
      message: "Todos os homens possuem exatamente um domingo de folga no mês."
    });
  }

  // HOM-002 e HOM-004:
  // Dois homens nunca podem folgar na mesma data.
  const daysOffByDate = new Map<string, string[]>();

  for (const entry of menSchedule) {
    if (entry.status !== "DAY_OFF") continue;

    const names = daysOffByDate.get(entry.date) ?? [];
    const man = men.find((employee) => employee.id === entry.employeeId);

    if (man) {
      names.push(man.name);
      daysOffByDate.set(entry.date, names);
    }
  }

  const conflictingDays = [...daysOffByDate.entries()].filter(
    ([, names]) => names.length > 1
  );

  const sundayConflicts = conflictingDays.filter(([date]) =>
    isSunday(date)
  );

  const weekdayConflicts = conflictingDays.filter(([date]) =>
    !isSunday(date)
  );

  results.push({
    ruleCode: "HOM-002",
    passed: sundayConflicts.length === 0,
    message:
      sundayConflicts.length === 0
        ? "Nenhum homem folga no mesmo domingo que outro."
        : "Existem homens com folga no mesmo domingo: " +
          sundayConflicts
            .map(([date, names]) => `${date}: ${names.join(", ")}`)
            .join("; ")
  });

  results.push({
    ruleCode: "HOM-004",
    passed: weekdayConflicts.length === 0,
    message:
      weekdayConflicts.length === 0
        ? "Nenhum homem possui folga na mesma data que outro."
        : "Existem homens com folga na mesma data: " +
          weekdayConflicts
            .map(([date, names]) => `${date}: ${names.join(", ")}`)
            .join("; ")
  });

  // HOM-003:
  // De segunda a sábado, pelo menos um homem
  // deve estar escalado para o fechamento.
  const dates = [
    ...new Set(monthlySchedule.map((entry) => entry.date))
  ].filter((date) => !isSunday(date));

  const datesWithoutMaleClosing = dates.filter((date) => {
    return !menSchedule.some(
      (entry) =>
        entry.date === date &&
        entry.status === "WORK" &&
        entry.shift === "CLOSING"
    );
  });

  results.push({
    ruleCode: "HOM-003",
    passed: datesWithoutMaleClosing.length === 0,
    message:
      datesWithoutMaleClosing.length === 0
        ? "Todos os dias de segunda a sábado possuem pelo menos um homem no fechamento."
        : "Não há homem escalado para o fechamento nas seguintes datas: " +
          datesWithoutMaleClosing.join(", ")
  });

  return results;
}
