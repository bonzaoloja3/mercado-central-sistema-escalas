/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { Router } from "express";
import { asyncHandler } from "../../shared/async-handler.js";
import { staffingController } from "./staffing.controller.js";

export const staffingRoutes = Router();

staffingRoutes.get(
  "/staffing",
  asyncHandler(staffingController.list)
);

staffingRoutes.put(
  "/staffing",
  asyncHandler(staffingController.save)
);
