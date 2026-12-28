/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Define o turno de domingo: 07:45–14:00, intervalo de 15 minutos e 360 minutos líquidos (6h).
- É uma definição de horário; não determina quem trabalha no domingo.
*/


/**
 * REGRA: JORNADA DE DOMINGO
 *
 * Entrada: 07:45
 * Saída: 14:00
 * Intervalo: 15 minutos
 * Jornada líquida: 6 horas
 */

export const SUNDAY_SHIFT = {
  code: "SUNDAY",
  name: "Domingo",
  start: "07:45",
  end: "14:00",
  breakMinutes: 15,
  workedMinutes: 360,
} as const;

export function getSundayWorkedMinutes(): number {
  return SUNDAY_SHIFT.workedMinutes;
}
