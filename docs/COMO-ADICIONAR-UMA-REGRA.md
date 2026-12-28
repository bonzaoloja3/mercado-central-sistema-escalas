# Como adicionar uma regra

1. Definir o comportamento exato com o responsável.
2. Escolher o próximo código livre no catálogo.
3. Implementar no arquivo do domínio correto em `backend/src/rules-engine/`.
4. Documentar objetivo, escopo, prioridade, entradas e exceções.
5. Criar testes unitários.
6. Integrar ao `engine.ts` somente depois dos testes.
7. Atualizar o catálogo para Implementada.
8. Executar `npm test` e `npm run build`.

Não criar arquivos por funcionário. Exceções individuais devem ser configurações/dados, processadas por uma regra geral.
