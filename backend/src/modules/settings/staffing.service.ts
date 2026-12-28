/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { staffingRepository } from "./staffing.repository.js";
import type { StaffingSettingInput } from "./staffing.validation.js";

import {
  evaluateDailyStaffingRules,
  type RuleResult,
} from "../../rules-engine/engine.js";

import type {
  DailyStaffingAssignment,
  DailyStaffingSetting,
} from "../../rules-engine/staffing/staffing.rules.js";

export const staffingService = {
  list: () => staffingRepository.list(),

  save: (items: StaffingSettingInput[]) =>
    staffingRepository.saveMany(items),

  // Converte as configurações do banco para o formato do motor.
  listForRules: async (): Promise<DailyStaffingSetting[]> => {
    const settings = await staffingRepository.list();

    return settings.map((item) => ({
      dayOfWeek: item.dayOfWeek as DailyStaffingSetting["dayOfWeek"],
      period:
        item.period === "UNIVERSAL"
          ? "SUNDAY"
          : item.period as DailyStaffingSetting["period"],
      minimumCashiers: item.minimumCashiers,
      minimumOperational: item.minimumOperational,
    }));
  },

  // Busca as configurações e valida os funcionários escalados.
  validateStaffing: async (
    assignments: DailyStaffingAssignment[],
  ): Promise<RuleResult[]> => {
    const settings = await staffingService.listForRules();

    return evaluateDailyStaffingRules(assignments, settings);
  },
};
