/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/


import type { Request, Response } from "express";

import { employeeService } from "./employee.service.js";
import { employeeInputSchema } from "./employee.validation.js";
import { HttpError } from "../../shared/http-error.js";

export const employeeController = {
  async list(_req: Request, res: Response) {
    res.json(await employeeService.list());
  },

  async create(req: Request, res: Response) {
    const parsed = employeeInputSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new HttpError(400, parsed.error.message);
    }

    res.status(201).json(
      await employeeService.create(parsed.data)
    );
  },

  async update(req: Request, res: Response) {
    const parsed = employeeInputSchema.safeParse(req.body);

    if (!parsed.success) {
      throw new HttpError(400, parsed.error.message);
    }

    const employeeId = String(req.params.id);

    res.json(
      await employeeService.update(employeeId, parsed.data)
    );
  },

  async remove(req: Request, res: Response) {
    const employeeId = String(req.params.id);
    res.json(await employeeService.setActive(employeeId, false));
  },

  async setActive(req: Request, res: Response) {
    if (typeof req.body.active !== "boolean") {
      throw new HttpError(
        400,
        "Informe active como booleano."
      );
    }

    const employeeId = String(req.params.id);

    res.json(
      await employeeService.setActive(
        employeeId,
        req.body.active
      )
    );
  },
};
