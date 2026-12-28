/*
AUDITORIA DAS REGRAS DE GERAÇÃO
- Arquivo de infraestrutura/entrada da aplicação.
- Não define diretamente regras de escala; pode registrar rotas, inicializar serviços ou tratar requisições.
*/

import "dotenv/config";
import { z } from "zod";
const schema = z.object({
  PORT: z.coerce.number().default(3333),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL não configurada"),
  DIRECT_URL: z.string().min(1, "DIRECT_URL não configurada"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET deve ter pelo menos 32 caracteres")
});
export const env = schema.parse(process.env);
