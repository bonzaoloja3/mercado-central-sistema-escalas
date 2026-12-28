/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Valida dias de folga atribuídos contra dias proibidos, folga fixa e preferência individual.
- CONDICIONAIS: cada campo só se aplica quando configurado para o funcionário.
- A preferência é distinguida das restrições; preferenceMet informa atendimento da preferência.
- A severidade final depende de como o gerador semanal consome o resultado.
*/


import type { Weekday } from "./weekly-days-off.rules.js";

export interface IndividualDaysOffInput {
  employeeName: string;
  assignedDaysOff: Weekday[];
  daysNotOff: Weekday[];
  fixedDayOff: Weekday | null;
  preferredDayOff: Weekday | null;
}

export interface IndividualDaysOffResult {
  valid: boolean;
  preferenceMet: boolean | null;
  messages: string[];
}

export function validateIndividualDaysOff({
  employeeName,
  assignedDaysOff,
  daysNotOff,
  fixedDayOff,
  preferredDayOff,
}: IndividualDaysOffInput): IndividualDaysOffResult {
  const messages: string[] = [];
  let valid = true;

  const uniqueDaysOff = [...new Set(assignedDaysOff)];

  if (uniqueDaysOff.length !== assignedDaysOff.length) {
    messages.push("Existem dias de folga duplicados.");
    valid = false;
  }

  if (fixedDayOff && daysNotOff.includes(fixedDayOff)) {
    messages.push(
      `A folga fixa (${fixedDayOff}) também está cadastrada como dia proibido.`,
    );
    valid = false;
  }

  const forbiddenDays = uniqueDaysOff.filter((day) =>
    daysNotOff.includes(day),
  );

  if (forbiddenDays.length > 0) {
    messages.push(
      `Folga em dia não permitido: ${forbiddenDays.join(", ")}.`,
    );
    valid = false;
  }

  if (fixedDayOff && !uniqueDaysOff.includes(fixedDayOff)) {
    messages.push(`A folga fixa obrigatória é ${fixedDayOff}.`);
    valid = false;
  }

  const preferenceMet = preferredDayOff
    ? uniqueDaysOff.includes(preferredDayOff)
    : null;

  if (preferredDayOff && !preferenceMet) {
    messages.push(
      `A preferência de folga (${preferredDayOff}) não foi atendida.`,
    );
  }

  if (valid && messages.length === 0) {
    messages.push(
      `${employeeName}: restrições individuais de folga respeitadas.`,
    );
  } else if (valid) {
    messages.unshift(
      `${employeeName}: escala válida, mas existe preferência não atendida.`,
    );
  } else {
    messages.unshift(`${employeeName}: existem restrições não atendidas.`);
  }

  return {
    valid,
    preferenceMet,
    messages,
  };
}
