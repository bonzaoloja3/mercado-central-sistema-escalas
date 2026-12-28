/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import type { Request, Response } from "express";
import { HttpError } from "../../shared/http-error.js";
import { staffingService } from "./staffing.service.js";
import { staffingSettingsSchema } from "./staffing.validation.js";

export const staffingController = {
  async list(_req: Request, res: Response) {
    const settings = await staffingService.list();
    res.json(settings);
  },

  async save(req: Request, res: Response) {
    const parsed = staffingSettingsSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new HttpError(400, parsed.error.message);
    }

    const settings = await staffingService.save(parsed.data);

    res.json(settings);
  },
};
