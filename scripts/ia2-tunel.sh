#!/usr/bin/env bash
# Abre o túnel SSH local até a ponte ia2 do bot.
#   IA2_SSH=usuario@servidor IA2_PORTA=6702 ./scripts/ia2-tunel.sh
# Se a chave não estiver no servidor, use SSHPASS=<senha> (precisa de sshpass).

set -u

HOST="${IA2_SSH:?defina IA2_SSH=usuario@host}"
PORTA="${IA2_PORTA:-6702}"

if pgrep -f "L ${PORTA}:127.0.0.1:${PORTA}" > /dev/null 2>&1; then
  echo "túnel já está de pé na porta ${PORTA}"
  exit 0
fi

OPCOES=(-N -o StrictHostKeyChecking=accept-new -o ExitOnForwardFailure=yes -L "${PORTA}:127.0.0.1:${PORTA}")

if [ -n "${SSHPASS:-}" ]; then
  exec sshpass -e ssh "${OPCOES[@]}" "$HOST"
fi

exec ssh "${OPCOES[@]}" "$HOST"
