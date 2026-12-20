#!/bin/bash
# Mantém o bot de pé. O display virtual (Xvfb) é criado sob demanda pelo
# serviço do navegador (src/services/browser), então aqui não sobe X.

cd "$(dirname "$0")" || exit 1

while true; do
  echo "Iniciando src/main.js..."
  node src/main.js
  echo "Bot fechou. Reiniciando em 3 segundos..."
  sleep 3
done
