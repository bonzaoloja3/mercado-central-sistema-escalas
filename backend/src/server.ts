/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Arquivo de infraestrutura/entrada da aplicação.
- Não define diretamente regras de escala; pode registrar rotas, inicializar serviços ou tratar requisições.
*/

import { app } from "./app.js";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { startScheduleCleanup } from "./modules/schedules/schedule-cleanup.service.js";

const stopScheduleCleanup = startScheduleCleanup();

const server = app.listen(env.PORT, () =>
  console.log(`API disponível em http://localhost:${env.PORT}`),
);

async function shutdown() {
  stopScheduleCleanup();
  server.close();
  await prisma.$disconnect();
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());
