/*
INICIALIZAÇÃO LOCAL DA API
*/

import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { startScheduleCleanup } from "./modules/schedules/schedule-cleanup.service.js";

const stopScheduleCleanup = startScheduleCleanup();

const server = app.listen(env.PORT, () => {
  console.log(`API disponível em http://localhost:${env.PORT}`);
});

async function shutdown() {
  console.log("Encerrando servidor...");

  stopScheduleCleanup();

  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
