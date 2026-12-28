/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida que no máximo um homem esteja de folga em cada dia e que exista ao menos um homem no fechamento de segunda a sábado e no turno de domingo.
- CONDICIONAL: só considera funcionários com gender MAN e atribuições fornecidas.
- Retorna valid=false quando descumprido, mas este arquivo não bloqueia a geração por conta própria; o efeito depende do chamador.
*/


export type StaffingWeekday =
  | "MONDAY"
  | "TUESDAY"
  | "WEDNESDAY"
  | "THURSDAY"
  | "FRIDAY"
  | "SATURDAY"
  | "SUNDAY";

export type StaffingShift = "OPENING" | "CLOSING" | "SUNDAY";

export interface DailyEmployeeAssignment {
  employeeId: string;
  employeeName: string;
  gender: "MAN" | "WOMAN";
  day: StaffingWeekday;
  isOff: boolean;
  shift?: StaffingShift;
}

export interface MaleStaffingResult {
  valid: boolean;
  ruleCode: string;
  message: string;
}

export function validateMaleDailyStaffing(
  assignments: DailyEmployeeAssignment[],
): MaleStaffingResult[] {
  const results: MaleStaffingResult[] = [];

  const weekdays: StaffingWeekday[] = [
    "MONDAY",
    "TUESDAY",
    "WEDNESDAY",
    "THURSDAY",
    "FRIDAY",
    "SATURDAY",
    "SUNDAY",
  ];

  for (const day of weekdays) {
    const dailyAssignments = assignments.filter(
      (assignment) => assignment.day === day,
    );

    const men = dailyAssignments.filter(
      (assignment) => assignment.gender === "MAN",
    );

    const menOff = men.filter((man) => man.isOff);

    results.push({
      valid: menOff.length <= 1,
      ruleCode: `MEN-DAYS-OFF-${day}`,
      message:
        menOff.length <= 1
          ? `${day}: regra de folgas dos homens cumprida.`
          : `${day}: dois ou mais homens estão de folga no mesmo dia.`,
    });

    const requiredShift: StaffingShift =
      day === "SUNDAY" ? "SUNDAY" : "CLOSING";

    const menOnClosing = men.filter(
      (man) => !man.isOff && man.shift === requiredShift,
    );

    results.push({
      valid: menOnClosing.length >= 1,
      ruleCode: `MAN-CLOSING-${day}`,
      message:
        menOnClosing.length >= 1
          ? `${day}: existe pelo menos um homem no fechamento.`
          : `${day}: é obrigatório ter pelo menos um homem no turno de fechamento.`,
    });
  }

  return results;
}
