import { prisma } from "../../config/prisma.js";
import { runWithStore } from "../../shared/tenant-context.js";

/**
 * Exclui escalas cuja data limite de armazenamento já venceu.
 *
 * A operação percorre todas as lojas e cria o contexto de cada uma,
 * preservando o isolamento multi-loja. Os relacionamentos de atribuições
 * e pendências são removidos pelo onDelete: Cascade do banco.
 */
export async function cleanupExpiredSchedules(
  now: Date = new Date(),
): Promise<number> {
  const stores = await prisma.store.findMany({
    select: {
      id: true,
    },
  });

  let totalDeleted = 0;

  for (const store of stores) {
    const result = await runWithStore(
      store.id,
      async () =>
        await prisma.schedule.deleteMany({
          where: {
            expiresAt: {
              lte: now,
            },
          },
        }),
    );

    totalDeleted += result.count;
  }

  return totalDeleted;
}

/**
 * Executa uma limpeza ao iniciar a API e depois uma vez por dia.
 * Evita duas limpezas simultâneas no mesmo processo.
 */
export function startScheduleCleanup(): () => void {
  let running = false;

  const runCleanup = async () => {
    if (running) return;

    running = true;

    try {
      const deleted = await cleanupExpiredSchedules();

      if (deleted > 0) {
        console.info(
          `[SCHEDULE CLEANUP] ${deleted} escala(s) vencida(s) removida(s).`,
        );
      }
    } catch (error) {
      console.error(
        "[SCHEDULE CLEANUP] Falha ao limpar escalas vencidas:",
        error,
      );
    } finally {
      running = false;
    }
  };

  void runCleanup();

  const interval = setInterval(
    () => void runCleanup(),
    24 * 60 * 60 * 1000,
  );

  return () => clearInterval(interval);
}
