# Relatório de validação — build e PostgreSQL

## Resultado real nesta execução

| Verificação | Resultado | Observação |
|---|---|---|
| Backend TypeScript (`tsc --noEmit`) | APROVADO | Compilação de tipos concluída sem erros após correções. |
| Backend TypeScript (`tsc`) | APROVADO | Saída JavaScript emitida em `backend/dist`. |
| Frontend TypeScript (`tsc -b`) | APROVADO | Verificação de tipos e referências concluída. |
| Testes de lógica isolados | APROVADOS | Executados diretamente nos módulos compilados: cobertura para abertura, preferência de fechamento, alocação de BOTH e compensação semanal de 42h. |
| Vitest completo | NÃO EXECUTADO | Dependência nativa opcional `@rollup/rollup-linux-x64-gnu` ausente no ambiente. |
| Vite produção (`vite build`) | NÃO EXECUTADO | Mesma dependência nativa opcional do Rollup ausente. |
| Prisma Client (`prisma generate`) | BLOQUEADO | Prisma tentou baixar o schema engine Linux; a rede do ambiente não resolve `binaries.prisma.sh` (`EAI_AGAIN`). |
| PostgreSQL real / migrations | NÃO TESTADO | Não há `.env`, `DATABASE_URL`, `DIRECT_URL` ou servidor PostgreSQL acessível fornecido para esta execução. |

## Correções encontradas durante a compilação

- Corrigida a passagem do intervalo da escala para a regra de folga fixa aos domingos; antes, a função referenciava `periodStart` e `periodEnd` fora do escopo.
- Incluída a relação `coveragesReceived` na consulta de funcionários, necessária para reconstruir coberturas ao adicionar funcionário a uma escala.
- Reforçado o isolamento multi-loja em consultas e alterações de funcionários, calendário, equipe mínima e escalas.
- O schema Prisma contém `scheduleUntil` e a migração `20261229091000_add_employee_schedule_until` correspondente. O Prisma Client usado temporariamente para a checagem TypeScript veio de um cache antigo e não continha esse campo; por isso foram usados casts localizados onde o schema já define o campo. Gere o Prisma Client atualizado no ambiente de instalação antes de executar a aplicação.

## Como concluir a validação no seu ambiente

Use uma cópia de segurança do banco. Não execute migrações diretamente no banco de produção sem revisar o estado atual.

### Backend (PowerShell)

```powershell
cd backend
npm ci
npx prisma generate
npx prisma validate
npx prisma migrate status
npm test
npm run build
```

### PostgreSQL

Confirme no `backend/.env`:

```env
DATABASE_URL="postgresql://USUARIO:SENHA@HOST:5432/BANCO?schema=public"
DIRECT_URL="postgresql://USUARIO:SENHA@HOST:5432/BANCO?schema=public"
```

`DATABASE_URL` e `DIRECT_URL` devem apontar para o banco correto, com permissões adequadas. Não compartilhe credenciais em mensagens públicas.

Depois de conferir o resultado de `npx prisma migrate status`, aplique as migrações pendentes somente no banco de teste/homologação:

```powershell
npx prisma migrate deploy
```

### Frontend (PowerShell)

```powershell
cd frontend
npm ci
npm run build
```

## Conteúdo do ZIP

- Código-fonte atualizado de backend e frontend.
- `package-lock.json` de ambos os projetos.
- Schema Prisma e histórico de migrações SQL.
- Arquivos `.env.example` (sem segredos).
- Saída TypeScript do backend em `backend/dist`.
- Documentação das regras e deste relatório.

`node_modules`, segredos `.env` e um `frontend/dist` antigo não são incluídos.
