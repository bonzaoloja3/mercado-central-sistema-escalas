# Atualização das regras do Gerador de Escalas

Esta atualização parte do ZIP `mercado_central_escalas_revisado.zip`.

## Alterações aplicadas

1. **Calendário separado por loja**
   - Consultas mensais do calendário filtram por `storeId`.
   - Edição e exclusão de eventos validam a loja da sessão.
   - As configurações de quantidade de funcionários (staffing) também são filtradas e gravadas por loja.
   - Consultas, histórico, publicação, arquivamento e edição de escalas foram protegidos pelo contexto da loja.

2. **Cobertura direcionada para abertura**
   - Quando um funcionário cadastrado como cobertura substitui outro que está de folga, o gerador força o substituto para abertura naquele dia.
   - A preferência normal de fechamento não prevalece sobre a cobertura.
   - Sem relação de cobertura cadastrada, a preferência de turno continua funcionando normalmente.
   - A atribuição é marcada como cobertura no registro da escala.

3. **Caixa + Operacional aos domingos**
   - O gerador tenta alocar cada funcionário `BOTH` em somente uma função.
   - Se os mínimos não puderem ser atendidos dessa forma, permite a contagem nas duas funções como exceção.
   - A validação final usa a mesma regra usada pelo otimizador.

4. **Folga fixa no domingo**
   - Se o funcionário tiver domingo como folga fixa, essa regra é priorizada.
   - Se for mulher com alternância dominical, o sistema gera uma pendência explicando que as duas regras entram em conflito.

5. **Folga preferencial no domingo**
   - Quando `preferredDayOff` está configurado como `SUNDAY`, a distribuição mensal considera essa preferência como preferência flexível.
   - As preferências de segunda a sábado continuam sendo avaliadas pelo gerador semanal.

6. **Regeneração**
   - Ao salvar uma nova geração do mesmo período e loja, as escalas anteriores não publicadas daquele período são removidas dentro da mesma transação que cria a nova.
   - Se a criação falhar, a transação faz rollback e preserva a escala anterior.
   - Escalas publicadas continuam protegidas contra substituição.

7. **Alterar somente o turno**
   - Foi adicionada a opção `Trocar somente o turno` no editor.
   - Permite mudar abertura/fechamento em um dia já marcado como trabalho, sem trocar a folga e sem reorganizar os demais dias.
   - Utiliza um horário de referência do próprio funcionário na mesma semana ou no restante do período.

8. **Compensação de domingo**
   - A regra existente de 42 horas semanais foi preservada.
   - Para funcionário 6x1 que trabalha domingo e está no fechamento, a entrada antecipada de 10:06 para 09:30 é coberta por teste.
   - A jornada semanal testada fecha em 42 horas.

## Testes adicionados

- Alocação de `BOTH` em uma função no domingo quando os mínimos permitem.
- Uso da contagem dupla como exceção quando necessário.
- Cobertura forçando abertura apesar da preferência de fechamento.
- Preferência de fechamento preservada sem cobertura.
- Compensação semanal de domingo com entrada antecipada e meta de 42 horas.

## Limitações que precisam ser consideradas

- A configuração de domingo no projeto continua sendo `SUNDAY_UNIVERSAL`; não existem campos independentes de abertura e fechamento para domingo. A escala dominical continua com turno universal, conforme o modelo existente.
- A frase “quando a pessoa trabalha no domingo essa folga preferencial que é passada para domingo” foi interpretada como preferência por domingo quando `preferredDayOff = SUNDAY`. Se a intenção for mover uma preferência de dia útil para o domingo da semana em que a pessoa trabalha, essa regra precisa de confirmação.
- Não foi possível executar o build completo, Vitest completo nem migrações contra o PostgreSQL real neste ambiente, porque a instalação das dependências não terminou. A análise sintática de 91 arquivos TypeScript/TSX passou, e os testes de lógica isolada para alocação dominical, cobertura e compensação foram executados com sucesso.
- Não foi adicionada migração de banco de dados; as alterações usam campos e relações já existentes no schema Prisma.

## Aplicação

1. Faça backup do banco antes de testar.
2. Preserve seu `.env` atual; ele não está incluído neste ZIP.
3. Na pasta `backend`, execute `npm ci` e `npx prisma generate`.
4. Execute `npm test` e `npm run build`.
5. Na pasta `frontend`, execute `npm ci` e `npm run build`.
6. Teste primeiro em homologação, principalmente calendário multi-loja, geração de domingo, cobertura e edição isolada de turno.
