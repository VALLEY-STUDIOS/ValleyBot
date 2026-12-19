// src/services/social/fila.js
// Fila por chat: um download por vez, na ordem em que os pedidos chegaram.

const filas = new Map();

const processar = async (chave) => {
  const fila = filas.get(chave);

  if (!fila || fila.rodando) return;

  fila.rodando = true;

  while (fila.itens.length) {
    const trabalho = fila.itens.shift();

    await trabalho().catch(() => {});
  }

  filas.delete(chave);
};

export const enfileirar = (chave, trabalho) => {
  const fila = filas.get(chave) ?? { itens: [], rodando: false };

  filas.set(chave, fila);
  fila.itens.push(trabalho);
  processar(chave);

  return fila.itens.length;
};

export default { enfileirar };
