// src/services/social/navegador.js
// Navegador headless compartilhado para raspar páginas que exigem JS.

import puppeteer from "puppeteer";

export const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const OCIOSO = 90000;

let instancia = null;
let relogio = null;

export const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const agendarFechamento = () => {
  clearTimeout(relogio);
  relogio = setTimeout(() => {
    fecharNavegador().catch(() => {});
  }, OCIOSO);
  relogio.unref?.();
};

export async function fecharNavegador() {
  const atual = instancia;

  instancia = null;
  clearTimeout(relogio);

  if (atual) await atual.close().catch(() => {});
}

export async function navegador() {
  if (instancia) {
    agendarFechamento();

    return instancia;
  }

  instancia = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--lang=pt-BR"],
    defaultViewport: { width: 1366, height: 900 }
  });

  instancia.once("disconnected", () => {
    instancia = null;
  });

  agendarFechamento();

  return instancia;
}

/** Abre a página, espera o JS rodar e devolve o que a função extrair. */
export async function comPagina(url, { espera = 4000, timeout = 45000 } = {}, acao) {
  const aberto = await navegador();
  const pagina = await aberto.newPage();

  try {
    await pagina.setUserAgent(UA);
    await pagina.setExtraHTTPHeaders({ "accept-language": "pt-BR,pt;q=0.9,en;q=0.8" });
    await pagina.goto(url, { waitUntil: "domcontentloaded", timeout });
    await esperar(espera);

    return await acao(pagina);
  } finally {
    await pagina.close().catch(() => {});
    agendarFechamento();
  }
}

process.once("exit", () => {
  instancia?.close?.().catch?.(() => {});
});

export default { navegador, comPagina, fecharNavegador, esperar, UA };
