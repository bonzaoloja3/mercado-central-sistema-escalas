# Revisão técnica — Mercado Central / Gerador de Escalas

## Alterações desta revisão

1. **Excluir funcionário:** exclusão lógica (`active = false`). O histórico de atribuições permanece no banco.
2. **Histórico:** a geração considera somente funcionários ativos; escalas anteriores continuam vinculadas ao cadastro arquivado.
3. **Caixa + Operacional:** novo valor `BOTH` no Prisma, validação, formulário e regras de cobertura. Um funcionário `BOTH` conta nos dois mínimos no mesmo turno.
4. **Inserir funcionário em escala existente:** novo botão na tela da escala e endpoint `POST /api/schedule/:id/employees`. As atribuições do funcionário são adicionadas a partir da data informada; as atribuições dos demais funcionários não são regeneradas. A cobertura é revalidada e as pendências são registradas.
5. **Data final individual:** campo opcional “Último dia na escala”. A data é inclusiva; depois dela o funcionário não recebe turnos. A geração registra avisos e recalcula a cobertura sem contar o funcionário após a data final.
6. **Edição manual:** a transferência da folga para domingo mantém o turno manual mesmo com reorganização habilitada. A referência de horário é do próprio funcionário; se não houver, o horário é calculado pelas regras de jornada. Regras individuais por data são validadas pelo campo e tipo corretos. A confirmação explícita permite salvar violações operacionais, que ficam registradas.
7. **Geração com avisos:** quando as combinações de regras entram em conflito, o gerador tenta uma distribuição de melhor esforço e registra as violações. Falhas estruturais (dados inválidos ou resultado incompleto) continuam bloqueadas para evitar salvar uma escala corrompida.
8. **Gerar novamente:** o botão cria uma nova versão; a versão anterior é mantida no histórico. Escalas publicadas não podem ser substituídas.
9. **Validação:** verificações sintáticas dos 89 arquivos TypeScript/TSX, testes isolados de `BOTH` e do fallback de folgas, além de simulação do fluxo de inclusão de funcionário com repositórios/serviços mockados.

## Migrações novas

- `20261229090000_add_employee_both_role`
- `20261229091000_add_employee_schedule_until`

Aplicar as migrações antes de iniciar o backend:

```bash
cd backend
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
npm test
```

Depois, no frontend:

```bash
cd frontend
npm ci
npm run build
```

## Limites da validação deste ambiente

O ambiente de revisão não conseguiu instalar as dependências NPM por indisponibilidade/timeout do registry e não possui acesso ao banco PostgreSQL do projeto. Portanto, não foi possível executar `prisma migrate deploy`, o build TypeScript completo, os testes Vitest completos ou testes de integração HTTP/DB. A verificação sintática e os testes isolados não substituem esses testes de integração.

**Não publicar em produção sem executar os comandos acima e testar a migração em uma cópia de homologação do banco.** Faça backup do banco antes das migrações.

## Configuração

Os arquivos `.env` reais foram deliberadamente omitidos do pacote. Use `backend/.env.example` e `frontend/.env.example` como referência e mantenha suas credenciais reais somente no ambiente local/servidor.
