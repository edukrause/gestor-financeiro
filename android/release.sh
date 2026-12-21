#!/usr/bin/env bash
# Publica uma nova versão do app Android.
# Uso:  ./release.sh 1.1.0 "O que mudou nesta versão" [--obrigatoria]
# Precisa de: KS_PASS (senha da chave) e KEYSTORE_FILE (caminho do .jks) no ambiente,
#             ANDROID_HOME apontando para o Android SDK e git com permissão de push.
set -euo pipefail
cd "$(dirname "$0")"

NAME="${1:?Informe a versão, ex.: 1.1.0}"
NOTES="${2:-Melhorias e correções.}"
REQUIRED="${3:-}"
REPO="edukrause/gestor-financeiro"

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
    "apkUrl": f"https://raw.githubusercontent.com/{repo}/app-updates/apk/gestor-financeiro-{name}.apk",
}, ensure_ascii=False, indent=2))
PY

git add version.properties
git commit -q -m "App Android $NAME"
git push -q

# Publica na branch app-updates (o app lê version.json de lá).
WT=$(mktemp -d)
git fetch -q origin app-updates
git worktree add -q "$WT" origin/app-updates
mkdir -p "$WT/apk"
cp "$APK" "$WT/apk/gestor-financeiro-$NAME.apk"
cp "$APK" "$WT/gestor-financeiro.apk"
cp "$OUT/version.json" "$WT/version.json"
git -C "$WT" add -A
git -C "$WT" commit -q -m "Publica app Android $NAME"
git -C "$WT" push -q origin HEAD:app-updates
git worktree remove --force "$WT"

echo "Publicado $NAME (versionCode $CODE). Link fixo para baixar a versão mais nova:"
echo "https://raw.githubusercontent.com/$REPO/app-updates/gestor-financeiro.apk"
