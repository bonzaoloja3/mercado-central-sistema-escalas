/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Define o turno de abertura de segunda a sábado: 08:00–17:54, intervalo de 90 minutos e 504 minutos líquidos (8h24).
- É uma definição de horário usada pelo validador e pelo gerador de horários; não distribui funcionários.
*/


/**
 * REGRA: HORÁRIO DE ABERTURA
 *
 * Segunda a sábado:
 * Entrada: 08:00
 * Saída: 17:54
 * Intervalo: 1h30
 * Jornada líquida: 8h24
 */

export const OPENING_SHIFT = {
  code: "OPENING",
  name: "Abertura",
  start: "08:00",
  end: "17:54",
  breakMinutes: 90,
  workedMinutes: 504,
} as const;

/**
 * Retorna a quantidade de minutos trabalhados no turno de abertura.
 */
export function getOpeningWorkedMinutes(): number {
  return OPENING_SHIFT.workedMinutes;
}
