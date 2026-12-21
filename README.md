# Site publicado no Cloudflare (gestor-financeiro.edukrause.workers.dev)

Esta branch guarda **exatamente o que está no ar**. O código-fonte das telas mais recentes
(custos fixos, investimentos, renda mensal, categorias) não está no GitHub, então esta
versão foi montada a partir do que estava publicado.

## Como está montado

- `deploy/dist/`: arquivos do site como estavam publicados antes (inalterados).
- `deploy/newfiles/`: telas atualizadas (com o filtro de período do Relatório).
- `deploy/worker/index.js`: servidor (API e login) como estava publicado.
- `deploy/worker/wrapper.js`: entrega as telas atualizadas no lugar das antigas.
- `deploy/patch_report.py` e `deploy/period.css`: filtro de período do Relatório, aplicado sobre o arquivo publicado.
- `deploy/picker.js` e `deploy/picker.css`: campos de seleção abrem a janela "Selecionar ..." do sistema.
- `deploy/schema.sql`: estrutura atual do banco D1 (sem dados).
- `fonte-recuperada/`: código-fonte original do servidor (TypeScript), recuperado do Cloudflare.

## Publicar

```bash
cd deploy
npx wrangler@4.170.0 deploy
```

## Voltar para a versão anterior ao filtro

```bash
npx wrangler rollback 3109ee35-ae02-4be0-be98-ee584b828108
```

**Atenção:** se publicar de novo a partir do computador (`npm run deploy` no projeto antigo),
o filtro de período some. O ideal é levar a mudança do Relatório para o código-fonte original
e enviar esse código para o GitHub.
