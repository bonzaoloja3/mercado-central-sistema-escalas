import { Prisma, PrismaClient } from "@prisma/client";
import { getCurrentStoreId } from "./tenant-context.js";

const TENANT_MODELS = new Set([
  "Employee",
  "StoreStaffingSetting",
  "StoreCalendarSetting",
  "Schedule",
]);

/**
 * Escopo automático por loja usando Prisma Client Extensions.
 * Prisma 6.19 não disponibiliza mais o middleware legado $use.
 * A loja vem exclusivamente do contexto criado pelo middleware de autenticação.
 */
export const tenantPrismaExtension = Prisma.defineExtension({
  name: "store-tenant-scope",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!TENANT_MODELS.has(model)) {
          return query(args);
        }

        const storeId = getCurrentStoreId();

        if (!storeId) {
          throw new Error(
            `Consulta ao modelo ${model} sem contexto de loja autenticada.`
          );
        }

        const scopedArgs = { ...(args as Record<string, any>) };

        const scopedOperations = new Set([
          "findUnique",
          "findUniqueOrThrow",
          "findFirst",
          "findFirstOrThrow",
          "findMany",
          "count",
          "aggregate",
          "groupBy",
          "update",
          "updateMany",
          "delete",
          "deleteMany",
        ]);

        if (scopedOperations.has(operation)) {
          scopedArgs.where = {
            ...(scopedArgs.where ?? {}),
            storeId,
          };
        }

        if (operation === "create") {
          scopedArgs.data = {
            ...(scopedArgs.data ?? {}),
            storeId,
          };
        }

        if (operation === "createMany") {
          const data = scopedArgs.data;

          scopedArgs.data = Array.isArray(data)
            ? data.map((item: Record<string, unknown>) => ({
                ...item,
                storeId,
              }))
            : {
                ...data,
                storeId,
              };
        }

        if (operation === "upsert") {
          scopedArgs.where = {
            ...(scopedArgs.where ?? {}),
            storeId,
          };

          scopedArgs.create = {
            ...(scopedArgs.create ?? {}),
            storeId,
          };
        }

        return query(scopedArgs as typeof args);
      },
    },
  },
});

export type TenantPrismaClient = ReturnType<PrismaClient["$extends"]>;