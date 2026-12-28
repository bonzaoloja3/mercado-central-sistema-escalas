/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Constrói as semanas do calendário mensal usadas pelo gerador, com início/fim da semana e domingo associado.
- Regra estrutural de período: as datas calculadas determinam quais semanas entram na escala, inclusive semanas que cruzam meses.
- Não define folgas, turnos ou preferências de funcionários.
*/

export interface CalendarWeek {
  weekNumber: number;
  startDate: string;
  endDate: string;
  sundayDate: string;
}

function formatDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function parseDate(dateString: string): Date {
  const [year, month, day] = dateString
    .split("-")
    .map(Number);

  const date = new Date(
    Date.UTC(year, month - 1, day),
  );

  if (
    !Number.isFinite(date.getTime()) ||
    formatDate(date) !== dateString
  ) {
    throw new Error(
      `Data inicial inválida: ${dateString}`,
    );
  }

  return date;
}

function getFirstMondayOfMonth(
  month: number,
  year: number,
): Date {
  const firstDay = new Date(
    Date.UTC(year, month - 1, 1),
  );

  const weekday = firstDay.getUTCDay();

  const daysSinceMonday =
    weekday === 0 ? 6 : weekday - 1;

  firstDay.setUTCDate(
    firstDay.getUTCDate() - daysSinceMonday,
  );

  return firstDay;
}

function getLastSundayOfMonth(
  month: number,
  year: number,
): Date {
  const lastDay = new Date(
    Date.UTC(year, month, 0),
  );

  const daysUntilSunday =
    lastDay.getUTCDay() === 0
      ? 0
      : 7 - lastDay.getUTCDay();

  lastDay.setUTCDate(
    lastDay.getUTCDate() + daysUntilSunday,
  );

  return lastDay;
}

export function getCalendarWeeks(
  month: number,
  year: number,
  periodStart?: string,
): CalendarWeek[] {
  // ==========================================
  // VALIDAR MÊS E ANO
  // ==========================================

  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 2000
  ) {
    throw new Error("Mês ou ano inválido.");
  }

  // ==========================================
  // DEFINIR INÍCIO DO PERÍODO
  // ==========================================

  const firstMonday = getFirstMondayOfMonth(
    month,
    year,
  );

  const currentMonday = periodStart
    ? parseDate(periodStart)
    : firstMonday;

  // ==========================================
  // DEFINIR FIM DO PERÍODO
  // ==========================================

  const lastSunday = getLastSundayOfMonth(
    month,
    year,
  );

  if (currentMonday > lastSunday) {
    return [];
  }

  const weeks: CalendarWeek[] = [];

  // ==========================================
  // GERAR SEMANAS COMPLETAS
  // ==========================================

  while (currentMonday <= lastSunday) {
    const currentSunday = new Date(currentMonday);

    currentSunday.setUTCDate(
      currentSunday.getUTCDate() + 6,
    );

    weeks.push({
      weekNumber: weeks.length + 1,
      startDate: formatDate(currentMonday),
      endDate: formatDate(currentSunday),
      sundayDate: formatDate(currentSunday),
    });

    currentMonday.setUTCDate(
      currentMonday.getUTCDate() + 7,
    );
  }

  return weeks;
}
