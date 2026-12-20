#!/bin/bash
# Instala as dependências do bot.
# Uso: bash install.sh [--force]
#   sem --force: só instala se node_modules ainda não existir.
#   --force:     reinstala do zero (pode substituir o valley-baileys local, veja README).

cd "$(dirname "$0")" || exit 1

set -u

if ! command -v node &> /dev/null; then
    echo "❌ Node.js não encontrado."
    exit 1
fi

NODE_VERSION=$(node -v | sed 's/v//' | cut -d. -f1)

if [ "$NODE_VERSION" -lt 22 ]; then
    echo "❌ Node.js versão 22+ necessária."
    exit 1
fi

if ! command -v npm &> /dev/null; then
    echo "❌ npm não encontrado."
    exit 1
fi

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

if [ -d node_modules ] && [ "$FORCE" -eq 0 ]; then
    echo "✅ node_modules já existe — nada a instalar (use --force para reinstalar)."
    exit 0
fi

if [ -f package-lock.json ]; then
    npm ci || npm install
else
    npm install
fi

if [ $? -ne 0 ]; then
    echo "❌ Falha ao instalar as dependências."
    exit 1
fi

echo "✅ Concluído. Inicie com: bash start.sh"
