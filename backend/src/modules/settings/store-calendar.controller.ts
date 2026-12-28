/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import type { Request, Response } from "express";
import { HttpError } from "../../shared/http-error.js";

import { storeCalendarService } from "./store-calendar.service.js";

import {
  storeCalendarSettingSchema,
  storeCalendarMonthSchema,
} from "./store-calendar.validation.js";

function getId(req: Request): string {
  const id = req.params.id;

  if (typeof id !== "string" || !id.trim()) {
    throw new HttpError(400, "Identificador inválido.");
  }

  return id;
}

export const storeCalendarController = {
  async list(req: Request, res: Response) {
    const parsed = storeCalendarMonthSchema.safeParse(
      req.query,
    );

    if (!parsed.success) {
      throw new HttpError(
        400,
        "Informe um mês e ano válidos.",
      );
    }

    const settings = await storeCalendarService.listByMonth(
      parsed.data.month,
      parsed.data.year,
    );

    res.json(settings);
  },

  async create(req: Request, res: Response) {
    const parsed = storeCalendarSettingSchema.safeParse(
      req.body,
    );

    if (!parsed.success) {
      throw new HttpError(400, parsed.error.message);
    }

    const setting = await storeCalendarService.create(
      parsed.data,
    );

    res.status(201).json(setting);
  },

  async update(req: Request, res: Response) {
    const parsed = storeCalendarSettingSchema.safeParse(
      req.body,
    );

    if (!parsed.success) {
      throw new HttpError(400, parsed.error.message);
    }

    const setting = await storeCalendarService.update(
      getId(req),
      parsed.data,
    );

    res.json(setting);
  },

  async delete(req: Request, res: Response) {
    const result = await storeCalendarService.delete(
      getId(req),
    );

    res.json(result);
  },
};
