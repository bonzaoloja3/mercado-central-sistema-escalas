# Retenção e consulta de escalas

## Regra de validade

A escala expira às 00:00 do horário de São Paulo no primeiro dia do segundo mês seguinte ao mês/ano salvo no `generationSnapshot`.

Exemplos:
- Dezembro/2026: expira em 01/02/2027.
- Janeiro/2027: expira em 01/03/2027.
- Fevereiro/2027: expira em 01/04/2027.

## Comportamento

- `POST /api/schedule/generate` primeiro procura uma escala não vencida para o mês/ano solicitado. Se encontrar, retorna o snapshot armazenado sem executar o gerador.
- `GET /api/schedule/period?month=12&year=2026` consulta uma escala específica sem gerar outra.
- A consulta da última escala também ignora escalas vencidas.
- A rotina de limpeza executa ao iniciar a API e depois a cada 24 horas.
- A limpeza percorre as lojas individualmente usando o contexto multi-loja. A exclusão de `Schedule` remove `ScheduleAssignment` e `SchedulePending` pelo `onDelete: Cascade`.
- Versões anteriores não são apagadas ao salvar uma nova versão.

## Migration

A migration `20261223120000_add_schedule_expiration` adiciona `expires_at`, preenche a data das escalas antigas que possuem `month` e `year` válidos no snapshot e cria um índice.

Registros antigos sem snapshot válido permanecem com `expires_at = NULL` para evitar uma exclusão baseada em uma data presumida. Eles não são removidos automaticamente até que uma data de validade confiável seja definida.

## Aplicação

No diretório do backend:

```powershell
npx prisma migrate deploy
npx prisma generate
npm run build
```

No diretório do frontend:

```powershell
npm run build
```

Não execute `prisma migrate reset`.
