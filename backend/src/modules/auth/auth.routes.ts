import { Router } from "express";
import { z } from "zod";
import { authService } from "./auth.service.js";
import { asyncHandler } from "../../shared/async-handler.js";
import { HttpError } from "../../shared/http-error.js";

export const authRoutes = Router();

authRoutes.post("/login", asyncHandler(async (req, res) => {
  const parsed = z.object({ username: z.string().trim().min(1).max(80), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Informe usuário e senha.");
  res.json(await authService.login(parsed.data.username, parsed.data.password));
}));
