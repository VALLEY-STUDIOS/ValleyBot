// src/services/social/tiktok.js
// O TikTok bloqueia o yt-dlp pelo IP do servidor: leio a página no navegador
// e baixo o vídeo de dentro dela, pra ir junto com os cookies da sessão.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";
import { comPagina } from "./navegador.js";

import { dataPath } from "../../core/paths.js";

const TMP = dataPath("tmp", "social");
const LIMITE = 80 * 1024 * 1024;

export const idDe = (url) => String(url ?? "").match(/\/video\/(\d+)/)?.[1] ?? null;

const extrair = (pagina) =>
  pagina.evaluate(() => {
    const bruto = document.querySelector("#__UNIVERSAL_DATA_FOR_REHYDRATION__")?.textContent;

    if (!bruto) return null;

    const escopo = JSON.parse(bruto).__DEFAULT_SCOPE__ ?? {};
    const item = escopo["webapp.video-detail"]?.itemInfo?.itemStruct;

    if (!item) return null;

    return {
      id: item.id,
      titulo: item.desc ?? "",
      autor: item.author?.uniqueId ?? "",
      capa: item.video?.cover ?? item.video?.originCover ?? "",
      play: item.video?.playAddr ?? "",
      views: item.stats?.playCount ?? 0,
      likes: item.stats?.diggCount ?? 0,
      duracao: item.video?.duration ?? 0
    };
  });

export async function info(url) {
  const dados = await comPagina(url, { espera: 5000 }, extrair);

  if (!dados?.play) throw new UserError("Não consegui ler esse TikTok (privado, removido ou bloqueado).");

  return { ...dados, url };
}

export async function baixar(url) {
  const pacote = await comPagina(url, { espera: 5000 }, (pagina) =>
    pagina.evaluate(async (limite) => {
      const bruto = document.querySelector("#__UNIVERSAL_DATA_FOR_REHYDRATION__")?.textContent;

      if (!bruto) return { erro: "sem dados na página" };

      const escopo = JSON.parse(bruto).__DEFAULT_SCOPE__ ?? {};
      const item = escopo["webapp.video-detail"]?.itemInfo?.itemStruct;

      if (!item?.video?.playAddr) return { erro: "sem endereço de vídeo" };

      const resposta = await fetch(item.video.playAddr, { credentials: "include" });

      if (!resposta.ok) return { erro: `status ${resposta.status}` };

      const bytes = new Uint8Array(await resposta.arrayBuffer());

      if (bytes.length > limite) return { erro: "vídeo grande demais" };

      let binario = "";
      const passo = 0x8000;

      for (let indice = 0; indice < bytes.length; indice += passo) {
        binario += String.fromCharCode.apply(null, bytes.subarray(indice, indice + passo));
      }

      return {
        base64: btoa(binario),
        info: {
          id: item.id,
          titulo: item.desc ?? "",
          autor: item.author?.uniqueId ?? "",
          capa: item.video?.cover ?? "",
          views: item.stats?.playCount ?? 0,
          likes: item.stats?.diggCount ?? 0,
          duracao: item.video?.duration ?? 0
        }
      };
    }, LIMITE)
  );

  if (!pacote?.base64) throw new UserError(`O TikTok não liberou o vídeo (${pacote?.erro ?? "sem resposta"}).`);

  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `tt-${pacote.info?.id ?? Date.now()}.mp4`);

  await writeFile(arquivo, Buffer.from(pacote.base64, "base64"));

  return { arquivo, ...pacote.info, url };
}

export async function buscar() {
  throw new UserError("A busca do TikTok só abre com login; manda o link do vídeo que eu baixo.");
}

export default { buscar, info, baixar, idDe };
