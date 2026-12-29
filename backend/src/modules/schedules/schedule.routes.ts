/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de consulta, persistência, edição e controle de escalas.
- As validações deste módulo se aplicam ao fluxo de edição/armazenamento e não devem ser confundidas automaticamente com regras usadas na geração inicial.
- Regras de edição podem revalidar folgas, domingos, cobertura, staffing e horários; observar se cada ocorrência gera erro, pendência ou bloqueio de confirmação.
*/

import { Router } from "express";

import {
  generateSchedule,
  getLatestSchedule,
  getScheduleByPeriod,
  previewEditSchedule,
  confirmEditSchedule,
  addEmployeeToExistingSchedule,
} from "./schedule.controller.js";

export const scheduleRoutes = Router();

// Geração e consulta
scheduleRoutes.post("/generate", generateSchedule);
scheduleRoutes.get("/latest", getLatestSchedule);
scheduleRoutes.get("/period", getScheduleByPeriod);

// Edição de folgas
scheduleRoutes.post(
  "/:id/edit/preview",
  previewEditSchedule,
);

scheduleRoutes.post(
  "/:id/edit/confirm",
  confirmEditSchedule,
);


scheduleRoutes.post(
  "/:id/employees",
  addEmployeeToExistingSchedule,
);
