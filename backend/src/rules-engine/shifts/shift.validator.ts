/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Define a meta semanal de 42 horas e calcula/valida os minutos de cada tipo de turno.
- Os horários e intervalos vêm das definições OPENING, CLOSING, SUNDAY_WORKER e SUNDAY.
- A validação de 42 horas retorna valid=false quando o total diverge, mas o bloqueio depende de quem consome esse resultado.
*/


import { OPENING_SHIFT } from "./opening.rules.js";
import { CLOSING_SHIFT } from "./closing.rules.js";
import { SUNDAY_WORKER_SHIFT } from "./shift-distribution.rules.js";
import { SUNDAY_SHIFT } from "./sunday.rules.js";

export const WEEKLY_WORKLOAD_MINUTES = 42 * 60;

export type ShiftType =
  | "OPENING"
  | "CLOSING"
  | "SUNDAY_WORKER"
  | "SUNDAY";

export interface ShiftDefinition {
  code: string;
  name: string;
  start: string;
  end: string;
  breakMinutes: number;
  workedMinutes: number;
}

export interface ShiftValidationResult {
  valid: boolean;
  message: string;
  workedMinutes: number;
}

const shifts: Record<ShiftType, ShiftDefinition> = {
  OPENING: OPENING_SHIFT,
  CLOSING: CLOSING_SHIFT,
  SUNDAY_WORKER: SUNDAY_WORKER_SHIFT,
  SUNDAY: SUNDAY_SHIFT,
};

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function calculateWorkedMinutes(
  shift: ShiftDefinition
): number {
  const totalMinutes =
    timeToMinutes(shift.end) - timeToMinutes(shift.start);

  return totalMinutes - shift.breakMinutes;
}

export function validateShift(
  type: ShiftType
): ShiftValidationResult {
  const shift = shifts[type];

  if (!shift) {
    return {
      valid: false,
      message: "Turno não encontrado.",
      workedMinutes: 0,
    };
  }

  const calculatedMinutes = calculateWorkedMinutes(shift);

  const valid = calculatedMinutes === shift.workedMinutes;

  return {
    valid,
    message: valid
      ? `${shift.name}: horário validado com sucesso.`
      : `${shift.name}: divergência no cálculo das horas.`,
    workedMinutes: calculatedMinutes,
  };
}

export function calculateWeeklyWorkload(
  shiftTypes: ShiftType[]
): number {
  return shiftTypes.reduce(
    (total, type) =>
      total + calculateWorkedMinutes(shifts[type]),
    0
  );
}

export function validateWeeklyWorkload(
  shiftTypes: ShiftType[]
) {
  const workedMinutes = calculateWeeklyWorkload(shiftTypes);
  const difference = workedMinutes - WEEKLY_WORKLOAD_MINUTES;

  return {
    valid: difference === 0,
    workedMinutes,
    targetMinutes: WEEKLY_WORKLOAD_MINUTES,
    differenceMinutes: difference,
    message:
      difference === 0
        ? "Jornada semanal de 42 horas cumprida."
        : `Diferença de ${Math.abs(difference) / 60} horas em relação à jornada semanal.`,
  };
}
