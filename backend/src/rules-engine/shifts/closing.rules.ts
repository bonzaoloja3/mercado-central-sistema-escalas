/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Define o turno de fechamento de segunda a sábado: 10:06–20:00, intervalo de 90 minutos e 504 minutos líquidos (8h24).
- É uma definição de horário usada pelo validador e pelo gerador de horários; não distribui funcionários.
*/


/**
 * REGRA: HORÁRIO DE FECHAMENTO
 *
 * Segunda a sábado:
 * Entrada: 10:06
 * Saída: 20:00
 * Intervalo: 1h30
 * Jornada líquida: 8h24
 */

export const CLOSING_SHIFT = {
  code: "CLOSING",
  name: "Fechamento",
  start: "10:06",
  end: "20:00",
  breakMinutes: 90,
  workedMinutes: 504,
} as const;

/**
 * Retorna a quantidade de minutos trabalhados no turno de fechamento.
 */
export function getClosingWorkedMinutes(): number {
  return CLOSING_SHIFT.workedMinutes;
}
