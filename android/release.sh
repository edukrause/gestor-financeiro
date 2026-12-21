#!/usr/bin/env bash
# Publica uma nova versão do app Android.
# Uso:  ./release.sh 1.1.0 "O que mudou nesta versão" [--obrigatoria]
# Precisa de: KS_PASS (senha da chave) e KEYSTORE_FILE (caminho do .jks) no ambiente,
#             ANDROID_HOME apontando para o Android SDK e o gh logado com acesso de escrita.
set -euo pipefail
cd "$(dirname "$0")"

NAME="${1:?Informe a versão, ex.: 1.1.0}"
NOTES="${2:-Melhorias e correções.}"
REQUIRED="${3:-}"
REPO="edukrause/gestor-financeiro"
TAG="app-v$NAME"

source <(grep -E '^(versionCode|versionName)=' version.properties)
CODE=$((versionCode + 1))
MIN=1
[ "$REQUIRED" = "--obrigatoria" ] && MIN=$CODE

printf 'versionCode=%s\nversionName=%s\n' "$CODE" "$NAME" > version.properties
gradle -q --no-daemon assembleRelease

OUT=release-out
rm -rf "$OUT" && mkdir -p "$OUT"
APK="$OUT/gestor-financeiro.apk"
cp app/build/outputs/apk/release/app-release.apk "$APK"
python3 - "$CODE" "$NAME" "$NOTES" "$MIN" "$REPO" > "$OUT/version.json" <<'PY'
import json, sys
code, name, notes, minimum, repo = sys.argv[1:]
print(json.dumps({
    "versionCode": int(code), "versionName": name, "notes": notes, "minVersionCode": int(minimum),
    "apkUrl": f"https://github.com/{repo}/releases/download/app-v{name}/gestor-financeiro.apk",
}, ensure_ascii=False, indent=2))
PY

git add version.properties
git commit -q -m "App Android $NAME"
gh release create "$TAG" "$APK" "$OUT/version.json" -R "$REPO" -t "App Android $NAME" -n "$NOTES" --latest
git push -q
echo "Publicado $TAG (versionCode $CODE). Link fixo para baixar:"
echo "https://github.com/$REPO/releases/latest/download/gestor-financeiro.apk"
