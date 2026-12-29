/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/

import { Router } from "express";
import { employeeController } from "./employee.controller.js";
import { asyncHandler } from "../../shared/async-handler.js";
export const employeeRoutes = Router();
employeeRoutes.get("/", asyncHandler(employeeController.list));
employeeRoutes.post("/", asyncHandler(employeeController.create));
employeeRoutes.put("/:id", asyncHandler(employeeController.update));
employeeRoutes.patch("/:id/active", asyncHandler(employeeController.setActive));
employeeRoutes.delete("/:id", asyncHandler(employeeController.remove));
