import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "./auth.service.js";
import { runWithStore } from "../../shared/tenant-context.js";
import { prisma } from "../../config/prisma.js";
import { HttpError } from "../../shared/http-error.js";

declare global {
  namespace Express {
    interface Request { auth?: { userId: string; storeId: string; username: string } }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new HttpError(401, "Faça login para continuar.");
    const payload = verifyToken(header.slice(7));
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, storeId: true, username: true, active: true, store: { select: { active: true } } } });
    if (!user || !user.active || !user.store.active || user.storeId !== payload.storeId) throw new HttpError(401, "Acesso não autorizado.");
    req.auth = { userId: user.id, storeId: user.storeId, username: user.username };
    runWithStore(user.storeId, () => next());
  } catch (error) { next(error); }
}
