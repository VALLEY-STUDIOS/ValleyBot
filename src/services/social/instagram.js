// src/services/social/instagram.js
// Busca pela página da hashtag (reels) e download pelo yt-dlp.

import { mkdir } from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";
import { metadados, ytdlp } from "./exec.js";
import { comPagina } from "./navegador.js";

import { dataPath } from "../../core/paths.js";

const TMP = dataPath("tmp", "social");

export const slug = (termo) =>
  String(termo ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 60);

export async function buscar(termo, limite = 12) {
  const etiqueta = slug(termo);

  if (!etiqueta) throw new UserError("Diz o termo da busca.");

  const itens = await comPagina(`https://www.instagram.com/explore/tags/${etiqueta}/`, { espera: 7000 }, (pagina) =>
    pagina.evaluate((maximo) => {
      const vistos = new Set();
      const saida = [];

      for (const ancora of document.querySelectorAll('a[href*="/reel/"], a[href*="/p/"]')) {
        const href = ancora.getAttribute("href")?.split("?")[0];

        if (!href || vistos.has(href)) continue;

        vistos.add(href);

        const imagem = ancora.querySelector("img");
        const pedacos = (ancora.innerText ?? "").split("\n").map((linha) => linha.trim()).filter(Boolean);

        const numero = pedacos[1] ?? "";
        const soNumero = /^[\d.,]+$/.test(numero);

        saida.push({
          url: `https://www.instagram.com${href}`,
          capa: imagem?.src ?? "",
          titulo: (imagem?.alt ?? pedacos.join(" · ")).slice(0, 120),
          autor: pedacos[0] ?? "",
          views: soNumero ? "" : numero,
          likes: soNumero ? numero : ""
        });

        if (saida.length >= maximo) break;
      }

      return saida;
    }, limite)
  );

  if (!itens.length) {
    const bloqueio = await comPagina(`https://www.instagram.com/explore/tags/${etiqueta}/`, { espera: 2500 }, (pagina) =>
      pagina.evaluate(() => /429|não está funcionando|not available/i.test(document.body?.innerText ?? ""))
    ).catch(() => false);

    if (bloqueio) throw new UserError("O Instagram bloqueou as buscas por agora (limite de acesso). Tenta de novo em uns minutos.");

    throw new UserError(`Não achei reels pra #${etiqueta} agora.`);
  }

  return itens;
}

export async function info(url) {
  const dados = await metadados(url).catch(() => ({}));

  return {
    id: dados.id ?? "",
    titulo: (dados.title ?? dados.description ?? "").slice(0, 140),
    autor: dados.uploader ?? dados.channel ?? "",
    capa: dados.thumbnail ?? "",
    duracao: dados.duration ?? 0,
    url
  };
}

export async function baixar(url) {
  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `ig-${Date.now()}.mp4`);

  await ytdlp(["-f", "bv*+ba/b", "--merge-output-format", "mp4", "-o", arquivo, url]);

  return { arquivo };
}

export default { buscar, info, baixar, slug };
