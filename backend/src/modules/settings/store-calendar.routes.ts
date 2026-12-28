/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { Router } from "express";
import { asyncHandler } from "../../shared/async-handler.js";
import { storeCalendarController } from "./store-calendar.controller.js";

export const storeCalendarRoutes = Router();

storeCalendarRoutes.get(
  "/store-calendar",
  asyncHandler(storeCalendarController.list),
);

storeCalendarRoutes.post(
  "/store-calendar",
  asyncHandler(storeCalendarController.create),
);

storeCalendarRoutes.put(
  "/store-calendar/:id",
  asyncHandler(storeCalendarController.update),
);

storeCalendarRoutes.delete(
  "/store-calendar/:id",
  asyncHandler(storeCalendarController.delete),
);
