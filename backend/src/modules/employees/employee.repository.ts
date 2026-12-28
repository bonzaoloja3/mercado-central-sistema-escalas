/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de cadastro/consulta de funcionários e seus atributos individuais.
- Os dados cadastrados (regime, gênero, função, disponibilidade, preferências, regras de folga e coberturas) alimentam o gerador; este arquivo não deve ser confundido com o algoritmo que aplica as regras.
- Validações de entrada garantem formato/consistência do cadastro, não necessariamente a viabilidade da escala.
*/


import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";
import type { EmployeeInput } from "./employee.validation.js";

const employeeInclude = {
  coveragesGiven: {
    select: {
      coveredEmployeeId: true,
    },
  },
  conflictsInitiated: {
    select: {
      conflictingEmployeeId: true,
    },
  },
  conflictsReceived: {
    select: {
      employeeId: true,
    },
  },
  dateOffRules: {
    select: {
      id: true,
      date: true,
      type: true,
      createdAt: true,
    },
    orderBy: {
      date: "asc" as const,
    },
  },
} as const;

function toDatabaseDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export const employeeRepository = {
  list: () =>
    prisma.employee.findMany({
      orderBy: { name: "asc" },
      include: employeeInclude,
    }),

  findById: (id: string) =>
    prisma.employee.findUnique({
      where: { id },
    }),

  create: async (data: EmployeeInput) => {
    const {
      covers,
      cannotHaveDayOffWith,
      dateOffRules,
      ...employee
    } = data;

    const storeId = getCurrentStoreId();
    if (!storeId) throw new Error("Loja não identificada na sessão.");

    return prisma.$transaction(async (tx) => {
      const created = await tx.employee.create({
        data: {
          ...employee,
          storeId,
          gender: employee.gender ?? null,
          preferredDayOff: employee.preferredDayOff ?? null,
          fixedDayOff: employee.fixedDayOff ?? null,
          coveragesGiven: {
            create: covers.map((coveredEmployeeId) => ({
              coveredEmployeeId,
            })),
          },
        },
      });

      if (cannotHaveDayOffWith.length > 0) {
        await tx.employeeDayOffConflict.createMany({
          data: cannotHaveDayOffWith.flatMap(
            (conflictingEmployeeId) => [
              {
                employeeId: created.id,
                conflictingEmployeeId,
              },
              {
                employeeId: conflictingEmployeeId,
                conflictingEmployeeId: created.id,
              },
            ],
          ),
        });
      }

      if (dateOffRules.length > 0) {
        await tx.employeeDateOffRule.createMany({
          data: dateOffRules.map((rule) => ({
            employeeId: created.id,
            date: toDatabaseDate(rule.date),
            type: rule.type,
          })),
        });
      }

      return tx.employee.findUniqueOrThrow({
        where: { id: created.id },
        include: employeeInclude,
      });
    });
  },

  update: async (id: string, data: EmployeeInput) => {
    const {
      covers,
      cannotHaveDayOffWith,
      dateOffRules,
      ...employee
    } = data;

    return prisma.$transaction(async (tx) => {
      await tx.employeeDayOffConflict.deleteMany({
        where: {
          OR: [
            { employeeId: id },
            { conflictingEmployeeId: id },
          ],
        },
      });

      await tx.employeeDateOffRule.deleteMany({
        where: { employeeId: id },
      });

      await tx.employee.update({
        where: { id },
        data: {
          ...employee,
          gender: employee.gender ?? null,
          preferredDayOff: employee.preferredDayOff ?? null,
          fixedDayOff: employee.fixedDayOff ?? null,
          coveragesGiven: {
            deleteMany: {},
            create: covers.map((coveredEmployeeId) => ({
              coveredEmployeeId,
            })),
          },
        },
      });

      if (cannotHaveDayOffWith.length > 0) {
        await tx.employeeDayOffConflict.createMany({
          data: cannotHaveDayOffWith.flatMap(
            (conflictingEmployeeId) => [
              {
                employeeId: id,
                conflictingEmployeeId,
              },
              {
                employeeId: conflictingEmployeeId,
                conflictingEmployeeId: id,
              },
            ],
          ),
        });
      }

      if (dateOffRules.length > 0) {
        await tx.employeeDateOffRule.createMany({
          data: dateOffRules.map((rule) => ({
            employeeId: id,
            date: toDatabaseDate(rule.date),
            type: rule.type,
          })),
        });
      }

      return tx.employee.findUniqueOrThrow({
        where: { id },
        include: employeeInclude,
      });
    });
  },

  setActive: (id: string, active: boolean) =>
    prisma.employee.update({
      where: { id },
      data: { active },
    }),
};
