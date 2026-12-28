# Implementação das regras obrigatórias — Mercado Central

Esta versão aplica as definições confirmadas pelo usuário no backend.

## Alterações

1. **42 horas semanais:** o gerador agora compara a jornada efetivamente calculada com a meta semanal. Cada dia `ALL_OFF` de segunda a sábado reduz a meta pelas horas-base que o funcionário cumpriria naquele dia, conforme regime e situação de domingo. Diferenças passam a ser erros bloqueantes, não apenas pendências.
2. **Folga fixa:** o gerador semanal filtra as combinações para manter a folga fixa. Se não existir combinação compatível, retorna falha em vez de escolher uma opção que viole a regra.
3. **Alternância dominical das mulheres:** continua validada no resultado efetivo, incluindo o histórico anterior; qualquer violação bloqueia o resultado mensal.
4. **Homens:** o resultado mensal é rejeitado se um homem cadastrado para trabalhar aos domingos não tiver exatamente um domingo de folga.
5. **Mínimos de equipe:** mínimos de caixas e operacionais são verificados como erros bloqueantes em cada dia/período configurado, inclusive domingo. Dias `ALL_OFF` são ignorados.

## Arquivos alterados

- `src/rules-engine/days-off/weekly-days-off.generator.ts`
- `src/rules-engine/shifts/shift-schedule.generator.ts`
- `src/rules-engine/sundays/monthly-sundays.generator.ts`
- `src/rules-engine/schedule-generator.service.ts`

## Verificação

Os quatro arquivos alterados passaram por transpilation/syntax check com TypeScript. A verificação completa `tsc --noEmit` não pôde ser concluída porque as dependências e definições de tipos do backend não estavam instaladas neste ambiente. Não foram executados testes integrados com o banco de dados.

## Observação importante

A redução proporcional para fechamento total foi implementada com a jornada-base diária calculada pelo regime (`SIX_BY_ONE`/`FIVE_BY_TWO`) e pela condição de trabalho aos domingos. Eventos `HOLIDAY` com a loja aberta não reduzem a meta; somente dias `ALL_OFF` reduzem.
