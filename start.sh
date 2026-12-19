#!/bin/bash
# Mantém o bot de pé. O display virtual (Xvfb) é criado sob demanda pelo
# serviço do navegador (src/services/browser), então aqui não sobe X.

while true; do
  echo "Iniciando bot.js..."
  node bot.js
  echo "Bot fechou. Reiniciando em 3 segundos..."
  sleep 3
done
