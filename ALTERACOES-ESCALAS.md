# Atualizações do sistema de escalas

## Incluído nesta versão

1. **Excluir funcionário sem apagar histórico:** a ação Excluir usa exclusão lógica (`active = false`). O funcionário deixa de participar das próximas gerações, mas permanece no banco para preservar `ScheduleAssignment` e escalas já armazenadas. Pode ser reativado.
2. **Cargo Caixa + Operacional:** novo valor `BOTH`. O motor de equipe conta esse funcionário nos dois requisitos simultaneamente, inclusive em validações de turnos e domingos.
3. **Gerar novamente:** o botão cria uma nova versão para o período selecionado. A versão anterior não é apagada. Escalas publicadas continuam protegidas.
4. **Avisos de validação:** a tela apresenta pendências gerais e por semana, além de erros gerais.
5. **Folga transferida para domingo:** ao mover uma folga de dia útil para domingo, é possível escolher abertura ou fechamento. O horário é copiado de um turno de referência do próprio funcionário na semana. Se não existir referência, a operação é bloqueada em vez de inventar horário.

## Migração obrigatória

Foi adicionada a migration `20261229090000_add_employee_both_role`:

```sql
ALTER TYPE employee_role ADD VALUE IF NOT EXISTS 'BOTH';
```

Aplicar com o procedimento normal de migrations do projeto antes de cadastrar funcionários com o novo cargo. Em ambientes de produção, fazer backup do banco antes da migration.

## Pontos que ainda exigem implementação separada

- Inserir automaticamente um funcionário em uma escala mensal já gerada, calculando apenas o período a partir da data de admissão e preservando as atribuições dos demais.
- Limitar a geração de um funcionário até uma data (férias/aviso prévio) como regra de disponibilidade do gerador.
- Edição manual irrestrita de horário/turno em qualquer data. O editor atual já permite transferir folgas e confirmar alterações com violações operacionais, mas ainda não oferece um editor completo de horários livres.

Esses três fluxos não foram simulados por alteração direta no banco ou por inclusão de atribuições vazias, porque isso poderia produzir uma escala visualmente inconsistente com as regras e com o snapshot salvo.
