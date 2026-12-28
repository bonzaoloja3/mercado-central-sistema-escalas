/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { HttpError } from "../../shared/http-error.js";
import { storeCalendarRepository } from "./store-calendar.repository.js";
import type { StoreCalendarSettingInput } from "./store-calendar.validation.js";

export const storeCalendarService = {
  listByMonth: (month: number, year: number) =>
    storeCalendarRepository.listByMonth(month, year),

  create: async (data: StoreCalendarSettingInput) => {
    return storeCalendarRepository.create(data);
  },

  update: async (
    id: string,
    data: StoreCalendarSettingInput,
  ) => {
    const existing = await storeCalendarRepository.findById(id);

    if (!existing) {
      throw new HttpError(
        404,
        "Configuração de calendário não encontrada.",
      );
    }

    return storeCalendarRepository.update(id, data);
  },

  delete: async (id: string) => {
    const existing = await storeCalendarRepository.findById(id);

    if (!existing) {
      throw new HttpError(
        404,
        "Configuração de calendário não encontrada.",
      );
    }

    await storeCalendarRepository.delete(id);

    return {
      message: "Configuração removida com sucesso.",
    };
  },
};
