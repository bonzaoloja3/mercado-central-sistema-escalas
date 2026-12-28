/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Arquivo de infraestrutura/entrada da aplicação.
- Não define diretamente regras de escala; pode registrar rotas, inicializar serviços ou tratar requisições.
*/


import express from "express";
import cors from "cors";

import { env } from "./config/env.js";

import { employeeRoutes } from "./modules/employees/employee.routes.js";

import { staffingRoutes } from "./modules/settings/staffing.routes.js";
import { storeCalendarRoutes } from "./modules/settings/store-calendar.routes.js";

import { HttpError } from "./shared/http-error.js";
import { scheduleRoutes } from "./modules/schedules/schedule.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { authenticate } from "./modules/auth/auth.middleware.js";

export const app = express();

app.use(cors({ origin: env.FRONTEND_URL }));
app.use(express.json());

app.get("/health", (_req, res) =>
  res.json({
    status: "ok",
    service: "mercado-central-escalas-api",
  })
);

// Login público. Todas as demais rotas exigem token com loja vinculada.
app.use("/api/auth", authRoutes);
app.use("/api", authenticate);

// Rotas de funcionários
app.use("/api/employees", employeeRoutes);

// Configurações de staffing existentes
app.use("/api/settings", staffingRoutes);

// Configurações do calendário da loja
app.use("/api/settings", storeCalendarRoutes);

// Rotas de geração e consulta de escalas
app.use("/api/schedule", scheduleRoutes);

// Tratamento de erros
app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    if (error instanceof HttpError) {
      res.status(error.statusCode).json({
        message: error.message,
      });
      return;
    }

    if (
      error &&
      typeof error === "object" &&
      "code" in error
    ) {
      if (error.code === "P2025") {
        res.status(404).json({
          message: "Registro não encontrado.",
        });
        return;
      }

      if (error.code === "P2002") {
        res.status(409).json({
          message:
            "Já existe uma configuração cadastrada para essa data.",
        });
        return;
      }
    }

    console.error(error);

    res.status(500).json({
      message: "Erro interno do servidor.",
    });
  }
);
