// src/services/browser/index.js
// Navegador headful num Xvfb próprio: abre, navega, captura tela e fecha.
// O Xvfb é gerenciado aqui porque o servidor não tem sessão gráfica;
// o VNC reaproveita esse mesmo display.

import { spawn } from "node:child_process";
import fs from "node:fs";

import puppeteer from "puppeteer";

import { UserError } from "../../core/errors.js";

let browser = null;
let page = null;
let xvfb = null;
let display = null;
let abrindo = null;

const LARGURA = 1280;
const ALTURA = 720;

const DISPLAY_INICIAL = Number(process.env.XVFB_DISPLAY ?? 90);

const displayLivre = () => {
  for (let numero = DISPLAY_INICIAL; numero < DISPLAY_INICIAL + 50; numero++) {
    if (!fs.existsSync(`/tmp/.X11-unix/X${numero}`)) return `:${numero}`;
  }

  throw new UserError("Não achei um display livre pro navegador.");
};

const subirXvfb = async () => {
  const alvo = displayLivre();

  xvfb = spawn("Xvfb", [alvo, "-screen", "0", `${LARGURA}x${ALTURA}x24`, "-ac"], { stdio: "ignore" });
  xvfb.once("exit", () => {
    xvfb = null;
  });

  for (let tentativa = 0; tentativa < 40; tentativa++) {
    if (fs.existsSync(`/tmp/.X11-unix/X${alvo.slice(1)}`)) {
      display = alvo;

      return alvo;
    }

    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  throw new UserError("O Xvfb não subiu.");
};

const derrubarXvfb = () => {
  if (xvfb) xvfb.kill("SIGTERM");

  xvfb = null;
  display = null;
};

const abrir = async () => {
  if (browser) return page;

  const tela = await subirXvfb();

  try {
    browser = await puppeteer.launch({
      headless: false,
      executablePath: process.env.CHROMIUM_PATH ?? undefined,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", `--window-size=${LARGURA},${ALTURA}`],
      env: { ...process.env, DISPLAY: tela },
      defaultViewport: { width: LARGURA, height: ALTURA }
    });
  } catch (erro) {
    derrubarXvfb();
    throw new UserError(`Não consegui abrir o Chrome (${erro.message.split("\n")[0]}).`);
  }

  page = await browser.newPage();
  await page.setViewport({ width: LARGURA, height: ALTURA });

  browser.once("disconnected", () => {
    browser = null;
    page = null;
    derrubarXvfb();
  });

  return page;
};

/** Abre o navegador se ainda não estiver aberto. */
export async function openBrowser() {
  if (!abrindo) {
    abrindo = abrir().finally(() => {
      abrindo = null;
    });
  }

  await abrindo;

  return page;
}

export async function closeBrowser() {
  const atual = browser;

  browser = null;
  page = null;

  if (atual) await atual.close().catch(() => {});

  derrubarXvfb();

  return true;
}

const normalizar = (url) => {
  const limpo = String(url ?? "").trim();

  if (!limpo) throw new UserError("Informe a URL. Ex: nav goto exemplo.com");

  const alvo = /^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`;

  try {
    new URL(alvo);
  } catch {
    throw new UserError(`URL inválida: ${limpo}`);
  }

  return alvo;
};

export async function goto(url) {
  const alvo = normalizar(url);
  const aba = await openBrowser();

  try {
    await aba.goto(alvo, { waitUntil: "domcontentloaded", timeout: 30000 });
  } catch (erro) {
    throw new UserError(`A página não abriu (${erro.message.split("\n")[0]}).`);
  }

  return { url: aba.url(), titulo: await aba.title().catch(() => "") };
}

export async function screenshot({ completo = false } = {}) {
  const aba = await openBrowser();

  return aba.screenshot({ type: "png", fullPage: completo });
}

export const isOpen = () => Boolean(browser && page);
export const currentPage = () => page;
export const currentDisplay = () => display ?? process.env.DISPLAY ?? null;

process.once("exit", derrubarXvfb);

export default { openBrowser, closeBrowser, goto, screenshot, isOpen, currentPage, currentDisplay };
