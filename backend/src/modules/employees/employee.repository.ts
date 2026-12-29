
import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";
import type { EmployeeInput } from "./employee.validation.js";

const employeeInclude = {
  coveragesGiven: {
    select: {
      coveredEmployeeId: true,
    },
  },
  coveragesReceived: {
    select: {
      coveringEmployeeId: true,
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

function toOptionalDatabaseDate(
  date: string | null | undefined,
): Date | null {
  return date ? toDatabaseDate(date) : null;
}

export const employeeRepository = {
  list: () => {
    const storeId = getCurrentStoreId();

    if (!storeId) {
      throw new Error("Loja não identificada na sessão.");
    }

    return prisma.employee.findMany({
      where: { storeId },
      orderBy: { name: "asc" },
      include: employeeInclude,
    });
  },

  findById: (id: string) => {
    const storeId = getCurrentStoreId();

    if (!storeId) {
      throw new Error("Loja não identificada na sessão.");
    }

    return prisma.employee.findFirst({
      where: { id, storeId },
    });
  },

  create: async (data: EmployeeInput) => {
    const {
      covers,
      cannotHaveDayOffWith,
      dateOffRules,
      scheduleUntil,
      ...employee
    } = data;

    const storeId = getCurrentStoreId();

    if (!storeId) {
      throw new Error("Loja não identificada na sessão.");
    }

    return prisma.$transaction(
      async (tx) => {
        const relatedIds = [
          ...new Set([
            ...covers,
            ...cannotHaveDayOffWith,
          ]),
        ];

        if (relatedIds.length) {
          const related = await tx.employee.findMany({
            where: {
              id: { in: relatedIds },
              storeId,
            },
            select: { id: true },
          });

          if (related.length !== relatedIds.length) {
            throw new Error(
              "Coberturas e incompatibilidades devem pertencer à mesma loja.",
            );
          }
        }

        const created = await tx.employee.create({
          data: ({
            ...employee,
            storeId,
            scheduleUntil:
              toOptionalDatabaseDate(scheduleUntil),
            gender: employee.gender ?? null,
            preferredDayOff:
              employee.preferredDayOff ?? null,
            fixedDayOff:
              employee.fixedDayOff ?? null,
            coveragesGiven: {
              create: covers.map((coveredEmployeeId) => ({
                coveredEmployeeId,
              })),
            },
          } as any),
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
      },
      {
        maxWait: 10000,
        timeout: 30000,
      },
    );
  },

  update: async (id: string, data: EmployeeInput) => {
    const {
      covers,
      cannotHaveDayOffWith,
      dateOffRules,
      scheduleUntil,
      ...employee
    } = data;

    const storeId = getCurrentStoreId();

    if (!storeId) {
      throw new Error("Loja não identificada na sessão.");
    }

    return prisma.$transaction(
      async (tx) => {
        const current = await tx.employee.findFirst({
          where: { id, storeId },
          select: { id: true },
        });

        if (!current) {
          throw new Error(
            "Funcionário não encontrado para esta loja.",
          );
        }

        const relatedIds = [
          ...new Set([
            ...covers,
            ...cannotHaveDayOffWith,
          ]),
        ];

        if (relatedIds.length) {
          const related = await tx.employee.findMany({
            where: {
              id: { in: relatedIds },
              storeId,
            },
            select: { id: true },
          });

          if (related.length !== relatedIds.length) {
            throw new Error(
              "Coberturas e incompatibilidades devem pertencer à mesma loja.",
            );
          }
        }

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
          data: ({
            ...employee,
            scheduleUntil:
              toOptionalDatabaseDate(scheduleUntil),
            gender: employee.gender ?? null,
            preferredDayOff:
              employee.preferredDayOff ?? null,
            fixedDayOff:
              employee.fixedDayOff ?? null,
            coveragesGiven: {
              deleteMany: {},
              create: covers.map((coveredEmployeeId) => ({
                coveredEmployeeId,
              })),
            },
          } as any),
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
      },
      {
        maxWait: 10000,
        timeout: 30000,
      },
    );
  },

  setActive: async (id: string, active: boolean) => {
    const storeId = getCurrentStoreId();

    if (!storeId) {
      throw new Error("Loja não identificada na sessão.");
    }

    const result = await prisma.employee.updateMany({
      where: { id, storeId },
      data: { active },
    });

    if (result.count === 0) {
      throw new Error(
        "Funcionário não encontrado para esta loja.",
      );
    }

    return { id, active };
  },
};
