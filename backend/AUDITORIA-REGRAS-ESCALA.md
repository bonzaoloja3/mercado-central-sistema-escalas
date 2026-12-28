# Auditoria do backend — Gerador de Escalas

## Escopo
Auditoria estática do backend enviado em `backend(2).zip`. Foram examinados os módulos do `rules-engine`, funcionários, configurações, escalas, schema Prisma e arquivos de inicialização. Nenhuma regra de negócio foi alterada; foram adicionados comentários de auditoria no início dos arquivos relevantes.

## Como interpretar as classificações
- **Obrigatória/bloqueante:** o fluxo efetivamente retorna falha ou impede salvar/confirmar.
- **Não obrigatória (pendência):** a geração pode prosseguir e registra alerta.
- **Maleável:** entra em pontuação/penalidade e pode ser sacrificada pelo algoritmo.
- **Condicional:** só vale quando o cadastro, dia, evento ou situação correspondente se aplica.

## Fluxo observado
1. `schedule-generator.service.ts` valida mês/ano, busca funcionários ativos, configurações de staffing, período e calendário.
2. Carrega histórico de domingos e distribui domingos por mês com `monthly-sundays.generator.ts`.
3. Para cada semana, `weekly-days-off.generator.ts` distribui folgas.
4. `shift-assignment.generator.ts` distribui abertura/fechamento.
5. `shift-schedule.generator.ts` monta horários e calcula jornadas.
6. O serviço consolida `errors` e `pending`. A escala não é salva quando uma semana falha ou quando há erros semanais; pendências são mantidas separadamente.

## Regras identificadas

### Folgas semanais
- Regime `SIX_BY_ONE`: o gerador calcula 1 folga individual semanal.
- Regime `FIVE_BY_TWO`: o gerador calcula 2 folgas individuais semanais.
- Quando o funcionário não trabalha no domingo, esse domingo é contado como uma das folgas, reduzindo as folgas de dias úteis a distribuir.
- Dias fechados e domingo fechado alteram a quantidade/dias disponíveis.
- `MUST_OFF`, `CANNOT_OFF`, `daysNotOff`, folga fixa e preferência entram na pontuação de opções. O gerador procura a combinação de menor penalidade.
- Após escolher, violações dessas regras são registradas em `pending`. O gerador semanal retorna `success: true` com `errors: []` mesmo com pendências de regra.
- Conflito entre dois homens no mesmo dia, conflito cadastrado e relação de cobertura também são relatados como pendências no resultado final. Portanto, não são bloqueios absolutos nessa etapa.

### Domingos
- Funcionário com `worksSunday=false`: não deve receber domingo trabalhado.
- Homem que trabalha aos domingos: exatamente um domingo de folga no mês, segundo `monthly-sundays.rules.ts`.
- Mulher: alternância trabalho/folga entre domingos abertos, incluindo o último domingo anterior quando existe histórico.
- O gerador mensal pontua déficits de staffing, violações obrigatórias, regras masculinas, cobertura e alternância. Há uma busca por melhor combinação e geração de pendências.
- A severidade concreta depende do resultado final do gerador mensal (`success`) e de como o serviço mensal trata esse resultado. Não se deve interpretar cada parcela da pontuação como bloqueio independente.
- `men.rules.ts` contém validador separado para homens: exatamente um domingo de folga no mês, homens não folgarem na mesma data e pelo menos um homem no fechamento de segunda a sábado. Esse validador não aparece como etapa explícita no fluxo principal `generateMonthlySchedule`; sua existência não prova que seja executado na geração principal.

### Turnos e staffing
- Abertura: 08:00–17:54, intervalo de 90 min, 8h24 líquidas.
- Fechamento: 10:06–20:00, intervalo de 90 min, 8h24 líquidas.
- Funcionário que trabalha domingo: segunda a sábado 09:30–20:00, intervalo de 90 min, 9h líquidas.
- Domingo: 07:45–14:00, intervalo de 15 min, 6h líquidas.
- O validador define meta de 42 horas semanais, mas a validação isolada não determina bloqueio; o efeito depende do gerador de horários e do serviço.
- Mínimos de caixas e operacionais vêm das configurações `StoreStaffingSetting`, por dia e período.
- Preferência de turno e balanceamento são pontuados no gerador de turnos. Déficits e ausência de homem no fechamento aparecem como pendências no gerador de turnos; verificar a consolidação no serviço para o impacto final.

### Funcionários e calendário
- Dados individuais do funcionário alimentam as regras: regime, gênero, função, disponibilidade, preferência de turno, dias proibidos/obrigatórios, folga fixa, preferência de folga, conflitos e coberturas.
- Eventos de calendário podem fechar dias, fechar domingos e aplicar exceções/horários especiais.
- As regras individuais são condicionais aos campos configurados; não são regras universais para todos os funcionários.

## Pontos de atenção, duplicidades e possíveis conflitos
1. **Validação masculina duplicada/parcialmente divergente:** `employees/male-staffing.rules.ts` verifica no máximo um homem de folga por dia e homem no fechamento (ou turno de domingo); `sundays/men.rules.ts` verifica exatamente um domingo de folga por mês, homens não folgarem na mesma data e homem no fechamento de segunda a sábado. São validadores diferentes, com escopos e critérios distintos.
2. **Validador mensal de domingos vs gerador mensal:** `monthly-sundays.rules.ts` valida regras simples depois de receber a escala; `monthly-sundays.generator.ts` procura combinações com pontuação. Não assumir que ambos são executados em toda geração.
3. **42 horas vs turnos:** a meta de 42h está declarada em `shift.validator.ts`, enquanto os turnos-base somam 8h24 por dia, o turno especial de quem trabalha domingo soma 9h e o domingo soma 6h. O total semanal real depende da combinação de dias e do regime; conferir o algoritmo de `shift-schedule.generator.ts` antes de tratar 42h como invariável para toda semana.
4. **Folgas fixas e preferidas:** ambas são consideradas na pontuação do gerador semanal, mas a folga preferida também aparece em `preferenceMet`. A folga fixa não é absoluta no algoritmo atual: pode gerar pendência.
5. **Cobertura e conflitos:** são restrições pontuadas/checadas e podem virar pendências, não bloqueios absolutos na geração semanal.
6. **Arquivos PENDING_SPECIFICATION:** vários arquivos têm apenas marcador de especificação pendente e não implementam regra ativa. Foram identificados nos diretórios `cashiers`, `days-off`, `employees` e `sundays`.
7. **Módulo de edição:** `schedule-edit.service.ts` contém validações próprias para edição. Elas não devem ser confundidas com a geração inicial; uma edição pode ter critérios adicionais e seu próprio fluxo de confirmação.
8. **Dados iniciais:** `prisma/seed.ts` fornece valores de exemplo; não deve ser tratado como catálogo definitivo de regras da loja.

## Arquivos comentados
Os comentários foram adicionados no início dos arquivos TypeScript relevantes e no schema/seed, explicando o papel do arquivo e a natureza das regras. Nenhuma implementação foi reescrita.

## Limitações desta auditoria
A análise é estática: não executei geração com dados reais do banco nem testes automatizados. A classificação do impacto final de cada pendência depende do estado de dados e das combinações encontradas pelo algoritmo. O ZIP original continha `.env`; esse arquivo foi excluído do pacote de retorno por segurança.
