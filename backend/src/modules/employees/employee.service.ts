/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/


import { employeeRepository } from "./employee.repository.js";
import type { EmployeeInput } from "./employee.validation.js";
import { HttpError } from "../../shared/http-error.js";

type EmployeeWithRelations = {
  coveragesGiven?: { coveredEmployeeId: string }[];
  conflictsInitiated?: { conflictingEmployeeId: string }[];
  dateOffRules?: {
    id: string;
    date: Date;
    type: "CANNOT_OFF" | "MUST_OFF";
    createdAt: Date;
  }[];
};

function formatDate(date: Date): string {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

function present<T extends EmployeeWithRelations>(item: T) {
  const {
    coveragesGiven,
    conflictsInitiated,
    dateOffRules,
    ...employee
  } = item;

  return {
    ...employee,
    scheduleUntil: (employee as any).scheduleUntil
      ? formatDate((employee as any).scheduleUntil as Date)
      : null,
    covers: coveragesGiven?.map((x) => x.coveredEmployeeId) ?? [],
    cannotHaveDayOffWith:
      conflictsInitiated?.map((x) => x.conflictingEmployeeId) ?? [],
    dateOffRules:
      dateOffRules?.map((rule) => ({
        id: rule.id,
        date: formatDate(rule.date),
        type: rule.type,
      })) ?? [],
  };
}

async function validateEmployeeRelations(
  employeeId: string | null,
  data: EmployeeInput,
) {
  if (employeeId && data.covers.includes(employeeId)) {
    throw new HttpError(
      400,
      "Um funcionário não pode cobrir a si próprio.",
    );
  }

  if (
    employeeId &&
    data.cannotHaveDayOffWith.includes(employeeId)
  ) {
    throw new HttpError(
      400,
      "Um funcionário não pode ter incompatibilidade de folga consigo próprio.",
    );
  }

  const relatedIds = [
    ...new Set([
      ...data.covers,
      ...data.cannotHaveDayOffWith,
    ]),
  ];

  for (const relatedId of relatedIds) {
    if (!(await employeeRepository.findById(relatedId))) {
      throw new HttpError(
        400,
        `Funcionário não encontrado: ${relatedId}`,
      );
    }
  }
}

export const employeeService = {
  async list() {
    return (await employeeRepository.list()).map(present);
  },

  async create(data: EmployeeInput) {
    await validateEmployeeRelations(null, data);

    return present(
      await employeeRepository.create(data),
    );
  },

  async update(id: string, data: EmployeeInput) {
    if (!(await employeeRepository.findById(id))) {
      throw new HttpError(404, "Funcionário não encontrado.");
    }

    await validateEmployeeRelations(id, data);

    return present(
      await employeeRepository.update(id, data),
    );
  },

  async setActive(id: string, active: boolean) {
    if (!(await employeeRepository.findById(id))) {
      throw new HttpError(404, "Funcionário não encontrado.");
    }

    return employeeRepository.setActive(id, active);
  },
};
