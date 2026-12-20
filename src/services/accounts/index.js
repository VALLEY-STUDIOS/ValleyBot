// src/services/accounts/index.js
// Criação de contas em lote via serviço local (/create.sock).

import createRandomAccount from "./provider.js";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const randomDelay = (minMinutes, maxMinutes) => {
  const minSeconds = Math.max(0, minMinutes) * 60;
  const maxSeconds = Math.max(minSeconds, maxMinutes) * 60;
  return Math.floor(Math.random() * (maxSeconds - minSeconds + 1) + minSeconds) * 1000;
};

export const formatDuration = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * Cria `count` contas, aguardando um intervalo aleatório entre elas.
 * onProgress({ stage, index, total, message, waitMs, account })
 */
export async function createAccounts({
  count = 1,
  minMinutes = 0,
  maxMinutes = 0,
  onProgress = () => {}
} = {}) {
  const accounts = [];

  for (let index = 1; index <= count; index += 1) {
    if (index > 1) {
      await wait(2_000);

      const waitMs = randomDelay(minMinutes, maxMinutes);

      await onProgress({
        stage: "waiting",
        index,
        total: count,
        waitMs,
        message: `⏳ Conta n° ${index} em aprox ${formatDuration(waitMs)}.`
      });

      await wait(waitMs);
    }

    let log = "";

    const account = await createRandomAccount(async ({ message } = {}) => {
      if (!message) return;

      log += `${message}\n\n`;
      await onProgress({ stage: "running", index, total: count, message: log });
    });

    accounts.push(account);
    await onProgress({ stage: "done", index, total: count, account, message: log });
  }

  return accounts;
}

export { createRandomAccount };
export default createAccounts;
