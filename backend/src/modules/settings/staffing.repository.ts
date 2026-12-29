
/* Configurações de equipe mínima, isoladas automaticamente pela loja autenticada. */

import { prisma } from "../../config/prisma.js";
import { getCurrentStoreId } from "../../shared/tenant-context.js";
import type { StaffingSettingInput } from "./staffing.validation.js";

export const staffingRepository = {
  list: () => {
    const storeId = getCurrentStoreId();
    if (!storeId) throw new Error("Loja não identificada na sessão.");

    return prisma.storeStaffingSetting.findMany({
      where: { storeId },
      orderBy: [{ dayOfWeek: "asc" }, { period: "asc" }],
    });
  },

  saveMany: async (items: StaffingSettingInput[]) =>
    prisma.$transaction(
      async (tx) => {
        const storeId = getCurrentStoreId();

        if (!storeId) {
          throw new Error("Loja não identificada na sessão.");
        }

        const saved: any[] = [];

        for (const item of items) {
          const existing = await tx.storeStaffingSetting.findFirst({
            where: {
              storeId,
              dayOfWeek: item.dayOfWeek,
              period: item.period,
            },
            select: {
              id: true,
            },
          });

          if (existing) {
            saved.push(
              await tx.storeStaffingSetting.update({
                where: {
                  id: existing.id,
                },
                data: {
                  minimumCashiers: item.minimumCashiers,
                  minimumOperational: item.minimumOperational,
                },
              }),
            );
          } else {
            saved.push(
              await tx.storeStaffingSetting.create({
                data: {
                  ...item,
                  storeId,
                },
              }),
            );
          }
        }

        return saved;
      },
      {
        maxWait: 10000,
        timeout: 30000,
      },
    ),
};
