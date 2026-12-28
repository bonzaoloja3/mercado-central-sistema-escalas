/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Módulo de configurações operacionais e calendário da loja.
- Staffing define mínimos de caixas/operacionais por dia e período; calendário define eventos, fechamentos e exceções por data.
- São regras condicionais conforme configuração cadastrada; a aplicação na geração ocorre no rules-engine.
*/


import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";
import type { StoreCalendarSettingInput } from "./store-calendar.validation.js";

function toDatabaseDate(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

export const storeCalendarRepository = {
  listByMonth: (month: number, year: number) => {
    const startDate = new Date(
      Date.UTC(year, month - 1, 1),
    );

    const endDate = new Date(
      Date.UTC(year, month, 1),
    );

    return prisma.storeCalendarSetting.findMany({
      where: {
        date: {
          gte: startDate,
          lt: endDate,
        },
      },
      orderBy: {
        date: "asc",
      },
    });
  },

  findById: (id: string) =>
    prisma.storeCalendarSetting.findUnique({
      where: { id },
    }),

  create: async (data: StoreCalendarSettingInput) => {
    const storeId = getCurrentStoreId();
    if (!storeId) throw new Error("Loja não identificada na sessão.");
    const date = toDatabaseDate(data.date);

    if (data.type === "HOLIDAY") {
      return prisma.storeCalendarSetting.create({
        data: {
          storeId,
          date,
          type: "HOLIDAY",
          openingMinute: data.openingMinute ?? null,
          closingMinute: data.closingMinute ?? null,
          additionalDaysOff: null,
        },
      });
    }

    if (data.type === "ALL_OFF") {
      return prisma.storeCalendarSetting.create({
        data: {
          storeId,
          date,
          type: "ALL_OFF",
          openingMinute: null,
          closingMinute: null,
          additionalDaysOff: data.additionalDaysOff,
        },
      });
    }

    return prisma.storeCalendarSetting.create({
      data: {
        storeId,
        date,
        type: "NO_OFF",
        openingMinute: null,
        closingMinute: null,
        additionalDaysOff: null,
      },
    });
  },

  update: async (
    id: string,
    data: StoreCalendarSettingInput,
  ) => {
    const date = toDatabaseDate(data.date);

    if (data.type === "HOLIDAY") {
      return prisma.storeCalendarSetting.update({
        where: { id },
        data: {
          date,
          type: "HOLIDAY",
          openingMinute: data.openingMinute ?? null,
          closingMinute: data.closingMinute ?? null,
          additionalDaysOff: null,
        },
      });
    }

    if (data.type === "ALL_OFF") {
      return prisma.storeCalendarSetting.update({
        where: { id },
        data: {
          date,
          type: "ALL_OFF",
          openingMinute: null,
          closingMinute: null,
          additionalDaysOff: data.additionalDaysOff,
        },
      });
    }

    return prisma.storeCalendarSetting.update({
      where: { id },
      data: {
        date,
        type: "NO_OFF",
        openingMinute: null,
        closingMinute: null,
        additionalDaysOff: null,
      },
    });
  },

  delete: (id: string) =>
    prisma.storeCalendarSetting.delete({
      where: { id },
    }),
};
