import { createHmac, timingSafeEqual } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../shared/http-error.js";
import { verifyPassword } from "./password.js";
const TOKEN_TTL_SECONDS = 60 * 60 * 12;

type TokenPayload = { sub: string; storeId: string; username: string; exp: number };

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function sign(payload: TokenPayload): string {
  const header = encode({ alg: "HS256", typ: "JWT" });
  const body = encode(payload);
  const signature = createHmac("sha256", env.JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): TokenPayload {
  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "Sessão inválida.");
  const expected = createHmac("sha256", env.JWT_SECRET).update(`${parts[0]}.${parts[1]}`).digest();
  let received: Buffer;
  try { received = Buffer.from(parts[2], "base64url"); } catch { throw new HttpError(401, "Sessão inválida."); }
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new HttpError(401, "Sessão inválida.");
  let payload: TokenPayload;
  try { payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { throw new HttpError(401, "Sessão inválida."); }
  if (!payload.sub || !payload.storeId || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) throw new HttpError(401, "Sessão expirada. Entre novamente.");
  return payload;
}

export const authService = {
  async login(username: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { username },
      include: { store: { select: { id: true, name: true, slug: true, active: true } } },
    });
    if (!user || !user.active || !user.store.active || !(await verifyPassword(password, user.passwordHash))) {
      throw new HttpError(401, "Usuário ou senha inválidos.");
    }
    const now = Math.floor(Date.now() / 1000);
    const token = sign({ sub: user.id, storeId: user.storeId, username: user.username, exp: now + TOKEN_TTL_SECONDS });
    return { token, expiresIn: TOKEN_TTL_SECONDS, user: { id: user.id, username: user.username }, store: user.store };
  },
};
