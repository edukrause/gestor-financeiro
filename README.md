# Gestor Financeiro

Aplicação de finanças pessoais com cadastro e login, transações, favoritos, metas e relatório mensal. Os dados são guardados por conta no Cloudflare D1 e podem ser acessados pelo navegador no computador ou no celular.

[Abrir Gestor Financeiro](https://gestor-financeiro.edukrause.workers.dev)

## Acesso

Crie uma conta com e-mail e uma senha de 6 a 128 caracteres. Você pode usar letras, números e símbolos. Guarde o código exibido no cadastro. Ele permite recuperar o acesso e é substituído quando você troca ou recupera a senha. Use **Minha conta** para trocar a senha ou sair. Senhas cadastradas antes dessa mudança continuam válidas.

As contas começam vazias. Cadastre a renda como uma transação de entrada e os gastos como saídas. O campo de categoria sugere categorias já usadas. Selecione o mês na Visão geral ou no Relatório.

## Desenvolvimento

Use Node.js 22.12+ ou 24 LTS.

```bash
npm ci
npm run db:local
npm run dev
```

Antes de iniciar, copie `.dev.vars.example` para `.dev.vars` e preencha `AUTH_PEPPER` com um segredo local aleatório de pelo menos 32 caracteres. Abra o endereço mostrado pelo Wrangler. `npm run build` valida o TypeScript do React e do Worker e gera os arquivos estáticos.

## Publicação

O projeto usa Cloudflare Workers com arquivos estáticos e um banco D1 no binding `DB`. A configuração já aponta para o banco do ambiente hospedado. Ao usar outra conta, crie o banco nela e atualize seu ID em `wrangler.jsonc`. Autentique o Wrangler com `npx wrangler login`.

```bash
npx wrangler d1 migrations apply DB --remote
npm run deploy
```

Na primeira publicação de um ambiente, adicione `AUTH_PEPPER` como segredo do Worker. Use um valor aleatório exclusivo daquele ambiente. Preserve o mesmo valor em publicações seguintes para manter válidas as senhas existentes.

[Versão acadêmica](https://github.com/edukrause/gestor-financeiro/tree/fase-4-json) · [Protótipo no Figma](https://www.figma.com/design/UknwSmhfMRSCsfGy6sUwk6/Sem-t%C3%ADtulo?node-id=0-1)
