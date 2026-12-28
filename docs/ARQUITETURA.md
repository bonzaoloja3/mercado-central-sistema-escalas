# Arquitetura

Frontend -> API REST -> Controller -> Service -> Repository -> Prisma -> Supabase PostgreSQL.

- Componentes React cuidam da interface.
- Controllers recebem requisições e retornam respostas.
- Services coordenam os casos de uso.
- Repositories concentram acesso ao banco.
- Rules Engine contém regras de escala separadas por domínio.
- Toda regra implementada terá código, documentação e testes próprios.
- Regras são agrupadas por assunto, nunca por nome de funcionário.
