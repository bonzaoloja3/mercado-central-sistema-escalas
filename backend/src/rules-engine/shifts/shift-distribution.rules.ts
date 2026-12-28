/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Define o horário especial de segunda a sábado para quem trabalha no domingo: 09:30–20:00, intervalo de 90 minutos e 540 minutos líquidos (9h).
- É uma definição de horário; sua aplicação depende da condição de domingo trabalhado no gerador de horários.
*/


/**
 * REGRA: HORÁRIO ESPECIAL PARA QUEM TRABALHA NO DOMINGO
 *
 * Na semana em que o funcionário trabalha no domingo:
 * Segunda a sábado:
 * Entrada: 09:30
 * Saída: 20:00
 * Intervalo: 1h30
 * Jornada líquida: 9h por dia
 */

export const SUNDAY_WORKER_SHIFT = {
  code: "SUNDAY_WORKER",
  name: "Horário de compensação para quem trabalha no domingo",
  start: "09:30",
  end: "20:00",
  breakMinutes: 90,
  workedMinutes: 540,
} as const;

/**
 * Retorna a quantidade de minutos trabalhados no horário especial.
 */
export function getSundayWorkerWorkedMinutes(): number {
  return SUNDAY_WORKER_SHIFT.workedMinutes;
}
