# App Android do Gestor Financeiro

O app abre o site `https://gestor-financeiro.edukrause.workers.dev` dentro de um aplicativo.

## O que precisa de APK novo e o que não precisa

- **Mudanças no sistema** (telas, cálculos, banco de dados): basta publicar o site no Cloudflare.
  O app mostra a mudança na próxima vez que abrir. Nenhum APK novo.
- **Mudanças no próprio app** (ícone, nome, permissões, comportamento do Android): gere uma versão nova
  com `./release.sh`. Quem abrir o app recebe o aviso "Nova versão" e atualiza com um toque.

## Como a atualização funciona

1. Ao abrir (e a cada 30 minutos de uso), o app lê
   `https://raw.githubusercontent.com/edukrause/gestor-financeiro/app-updates/version.json`
   (branch `app-updates`, que guarda os APKs publicados).
2. Se `versionCode` for maior que o instalado, aparece o aviso com as novidades.
3. O APK é baixado e instalado **por cima** do atual. Mesmo pacote e mesma chave de assinatura:
   login, cookies e preferências continuam. Os dados financeiros ficam no banco D1 e nunca saem de lá.
4. Com `--obrigatoria`, versões antigas não podem pular a atualização.

## Publicar uma versão

```bash
export ANDROID_HOME=/caminho/do/android-sdk
export KEYSTORE_FILE=/caminho/seguro/gestor-financeiro.jks
export KS_PASS='senha-da-chave'
./release.sh 1.1.0 "O que mudou"            # opcional
./release.sh 1.2.0 "Correção importante" --obrigatoria
```

## Link para baixar

Sempre a versão mais nova: https://raw.githubusercontent.com/edukrause/gestor-financeiro/app-updates/gestor-financeiro.apk

## A chave de assinatura

`gestor-financeiro.jks` e a senha **não ficam no repositório** (ele é público). Guarde as duas em lugar
seguro (Google Drive, gerenciador de senhas). Sem essa chave, o Android não aceita atualizar o app
por cima: seria preciso desinstalar e instalar de novo (os dados financeiros continuam no servidor,
mas seria preciso entrar na conta de novo).
