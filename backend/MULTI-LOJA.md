# Implantação do acesso multi-loja

## O que muda

- Avenida Princesa Isabel, Rua Di Cavalcanti e Rua Henriqueta de Lisboa passam a ter usuários e dados independentes.
- O login retorna um token assinado que contém a loja vinculada ao usuário.
- O backend aplica o escopo da loja autenticada diretamente nas operações Prisma. O frontend não escolhe nem envia `storeId` para determinar o acesso.
- Funcionários, configurações de equipe, calendário e escalas recebem vínculo com a loja.
- Os registros que já existiam são migrados para Avenida Princesa Isabel (Loja 1).
- As regras e o algoritmo de geração não foram alterados intencionalmente.

## 1. Configurar variáveis

No `.env` do backend, mantenha `DATABASE_URL` e `DIRECT_URL` e acrescente:

```env
JWT_SECRET=gere_um_segredo_aleatorio_com_pelo_menos_32_caracteres
STORE1_USERNAME=loja1
STORE1_PASSWORD=senha_forte_diferente_para_a_loja_1
STORE2_USERNAME=loja2
STORE2_PASSWORD=senha_forte_diferente_para_a_loja_2
STORE3_USERNAME=loja3
STORE3_PASSWORD=senha_forte_diferente_para_a_loja_3
```

Use senhas próprias e não compartilhe o `.env`.

## 2. Instalar dependências e gerar Prisma Client

Na pasta do backend:

```bash
npm ci
npx prisma generate
```

## 3. Aplicar migração

Faça primeiro um backup do PostgreSQL/Supabase. Depois, na pasta do backend:

```bash
npx prisma migrate deploy
npx prisma generate
```

A migração cria as três lojas e associa todos os registros preexistentes à Loja 1. Ela não apaga funcionários nem escalas.

## 4. Criar/atualizar os três logins

Ainda na pasta do backend:

```bash
npm run db:setup-stores
```

O comando cria ou atualiza os usuários indicados pelas variáveis `STORE1_*`, `STORE2_*` e `STORE3_*`. Ao executá-lo novamente, as senhas são atualizadas para os valores atuais do `.env`.

## 5. Frontend

Configure `VITE_API_URL` para apontar para o backend e publique o frontend atualizado. A tela de login identifica a loja pelo usuário autenticado. Não há seletor de loja.

## 6. Verificações recomendadas antes de liberar

1. Entrar com cada usuário e confirmar o nome da unidade exibido no topo.
2. Cadastrar um funcionário na Loja 2 e confirmar que ele não aparece na Loja 1 nem na Loja 3.
3. Salvar staffing e calendário em lojas diferentes e confirmar que os valores não se misturam.
4. Gerar uma escala em cada loja e validar que histórico e edição permanecem isolados.
5. Testar uma chamada sem token e uma chamada com token inválido; ambas devem ser recusadas.

## Observações de segurança

- Não inclua `.env` em ZIPs ou repositórios.
- Configure `FRONTEND_URL` com a origem real do frontend em produção.
- Use HTTPS em produção.
- Não reutilize a mesma senha nas três unidades.
- O usuário da Loja 1 recebe os dados legados; as Lojas 2 e 3 começam sem funcionários, escalas ou configurações operacionais.
