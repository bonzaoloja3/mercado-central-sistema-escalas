# Mercado Central — Sistema de Escalas

Projeto-base: React + TypeScript + Tailwind, Node.js + Express, Supabase PostgreSQL + Prisma e Vitest.

## Estrutura
- `frontend/`: telas, componentes, tipos e serviços HTTP.
- `backend/`: API, validações, serviços, repositórios, Prisma e motor de regras.
- `docs/`: arquitetura, cadastro e catálogo de regras.

## Configuração
1. Crie um projeto PostgreSQL no Supabase.
2. Copie `backend/.env.example` para `backend/.env` e preencha `DATABASE_URL` e `DIRECT_URL`.
3. Backend: `cd backend && npm install && npx prisma generate && npx prisma migrate dev --name init && npm run dev`
4. Frontend: `cd frontend && npm install && npm run dev`

Depois da migration, execute `npm run db:seed` para inserir a equipe inicial. O seed é repetível e não presume o sexo de ninguém.

API: http://localhost:3333 — Health: `/health` — Funcionários: `/api/employees`.

O cadastro inclui nome, sexo (não presumido), cargo, ativo, regime 6x1/5x2, dias em que não deve folgar, folga preferencial, folga fixa, disponibilidade aos domingos, domingos alternados, preferência de turno e cobertura de funcionários.

Luciene e Claudia já têm `worksSunday=false`. O sexo de todos fica não informado até confirmação.

As regras estão organizadas por assunto, não por funcionário. Os arquivos do motor estão preparados, mas a lógica ainda não foi implementada. Vamos definir cada regra, documentar seu código e criar testes antes de ativá-la.

Não há armazenamento em arquivo JSON. Os dados são persistidos em tabelas relacionais PostgreSQL. JSON é usado somente como formato de comunicação da API. Não há ainda autenticação nem geração automática de escala.
