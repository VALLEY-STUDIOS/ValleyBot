// src/lib/messageCache.js
// Cache em memória das últimas mensagens (para comandos que precisam do
// envelope completo de uma mensagem marcada, como getfull).

const LIMITE = 50;
const TTL_MS = 30 * 60 * 1000;

const cache = globalThis.__valleyMessageCache ?? (globalThis.__valleyMessageCache = []);

export const salvarMensagem = (raw) => {
  const key = raw?.key;
  if (!key?.id) return;

  const existente = cache.findIndex(
    (item) => item?.key?.id === key.id && item?.key?.remoteJid === key.remoteJid
  );

  if (existente !== -1) cache.splice(existente, 1);

  cache.push({ raw, savedAt: Date.now() });

  while (cache.length > LIMITE) cache.shift();
};

const validade = (item) => Date.now() - (item?.savedAt ?? 0) < TTL_MS;

export const buscarMensagem = ({ id, jid } = {}) => {
  if (!id) return null;

  for (let index = cache.length - 1; index >= 0; index -= 1) {
    const item = cache[index];
    if (!validade(item)) continue;

    const key = item?.raw?.key;
    if (!key || key.id !== id) continue;
    if (jid && key.remoteJid && key.remoteJid !== jid) continue;

    return item.raw;
  }

  return null;
};

export const listarMensagens = () => cache.filter(validade).map((item) => item.raw);

export const limparCache = () => {
  cache.length = 0;
};

export { LIMITE, TTL_MS };
