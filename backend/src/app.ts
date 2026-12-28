/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Arquivo de infraestrutura/entrada da aplicação.
- Registra rotas, inicializa middlewares e trata requisições.
- Não define diretamente regras de escala.
*/

import express from "express";

import { env } from "./config/env.js";

import { employeeRoutes } from "./modules/employees/employee.routes.js";
import { staffingRoutes } from "./modules/settings/staffing.routes.js";
import { storeCalendarRoutes } from "./modules/settings/store-calendar.routes.js";

import { HttpError } from "./shared/http-error.js";
import { scheduleRoutes } from "./modules/schedules/schedule.routes.js";
import { authRoutes } from "./modules/auth/auth.routes.js";
import { authenticate } from "./modules/auth/auth.middleware.js";

export const app = express();

// ==========================================
// CORS
// ==========================================

const allowedOrigins = env.URL_FRONTEND
  .split(",")
  .map((url) => url.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  if (req.method === "OPTIONS") {
    if (origin && !allowedOrigins.includes(origin)) {
      return res.status(403).json({
        message: "Origem não autorizada.",
      });
    }

    return res.sendStatus(204);
  }

  next();
});

// ==========================================
// MIDDLEWARES
// ==========================================

app.use(express.json());

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "mercado-central-escalas-api",
  });
});

// ==========================================
// AUTENTICAÇÃO
// ==========================================

// Login público.
app.use("/api/auth", authRoutes);

// Todas as demais rotas exigem autenticação.
app.use("/api", authenticate);

// ==========================================
// ROTAS
// ==========================================

app.use("/api/employees", employeeRoutes);

app.use("/api/settings", staffingRoutes);

app.use("/api/settings", storeCalendarRoutes);

app.use("/api/schedule", scheduleRoutes);

// ==========================================
// ROTA NÃO ENCONTRADA
// ==========================================

app.use((_req, res) => {
  res.status(404).json({
    message: "Rota não encontrada.",
  });
});

// ==========================================
// TRATAMENTO DE ERROS
// ==========================================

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
          message: "Já existe uma configuração cadastrada para essa data.",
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
