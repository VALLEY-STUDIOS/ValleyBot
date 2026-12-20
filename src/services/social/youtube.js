// src/services/social/youtube.js
// Busca pelos resultados da página, info pelo oEmbed e download pelo yt-dlp.

import { mkdir, rm } from "node:fs/promises";
import path from "node:path";

import { UserError } from "../../core/errors.js";
import { cookiesDe } from "./cookies.js";
import { ytdlp } from "./exec.js";
import * as cobalt from "./youtube-cobalt.js";
import { UA } from "./navegador.js";

import { dataPath } from "../../core/paths.js";

const TMP = dataPath("tmp", "social");

export const idDe = (url) =>
  String(url ?? "").match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/)?.[1] ?? null;

const comLimite = async (itens, tarefa, simultaneos = 4) => {
  const saida = new Array(itens.length);
  let proximo = 0;

  await Promise.all(
    Array.from({ length: Math.min(simultaneos, itens.length) }, async () => {
      while (proximo < itens.length) {
        const indice = proximo++;

        saida[indice] = await tarefa(itens[indice], indice);
      }
    })
  );

  return saida;
};

// Curtidas não vêm na busca: a página do vídeo traz "com mais 8.927 pessoas".
const curtidas = async (id) => {
  if (!id) return "";

  const resposta = await fetch(`https://www.youtube.com/watch?v=${id}&hl=pt&gl=BR`, {
    headers: { "user-agent": UA, "accept-language": "pt-BR,pt;q=0.9" },
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);

  if (!resposta?.ok) return "";

  const html = await resposta.text();
  const achado = html.match(/com mais ([\d.,]+\s*(?:mil|mi|milh[aã]o|milh[oõ]es|bilh[aã]o|bilh[oõ]es)?)\s*pessoas/i);

  return achado?.[1]?.trim() ?? "";
};

const segundos = (texto) => {
  const partes = String(texto ?? "").split(":").map(Number);

  if (!partes.length || partes.some(Number.isNaN)) return 0;

  return partes.reduce((total, valor) => total * 60 + valor, 0);
};

export async function buscar(termo, limite = 12) {
  const alvo = `https://www.youtube.com/results?search_query=${encodeURIComponent(termo)}&hl=pt&gl=BR`;
  const resposta = await fetch(alvo, {
    headers: { "user-agent": UA, "accept-language": "pt-BR,pt;q=0.9" },
    signal: AbortSignal.timeout(25000)
  }).catch(() => null);

  if (!resposta?.ok) throw new UserError("O YouTube não respondeu agora.");

  const html = await resposta.text();
  const bruto = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];

  if (!bruto) throw new UserError("O YouTube mudou a página e eu não achei os resultados.");

  const encontrados = [];

  const andar = (no) => {
    if (!no || typeof no !== "object" || encontrados.length >= limite) return;

    if (no.videoRenderer) encontrados.push(no.videoRenderer);

    for (const valor of Object.values(no)) andar(valor);
  };

  andar(JSON.parse(bruto));

  const lista = encontrados.slice(0, limite).map((video) => ({
    titulo: video.title?.runs?.[0]?.text ?? "",
    autor: video.ownerText?.runs?.[0]?.text ?? video.longBylineText?.runs?.[0]?.text ?? "",
    capa: video.thumbnail?.thumbnails?.at(-1)?.url ?? "",
    views: video.viewCountText?.simpleText ?? video.shortViewCountText?.simpleText ?? "",
    likes: "",
    duracao: video.lengthText?.simpleText ?? "",
    segundos: segundos(video.lengthText?.simpleText),
    url: `https://www.youtube.com/watch?v=${video.videoId}`
  }));

  return comLimite(lista, async (item) => ({ ...item, likes: await curtidas(idDe(item.url)) }));
}

export async function info(url) {
  const id = idDe(url);

  if (!id) throw new UserError("Link do YouTube inválido.");

  const link = `https://www.youtube.com/watch?v=${id}`;
  const resposta = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(link)}&format=json`, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);

  if (!resposta?.ok) throw new UserError("Não consegui ler esse vídeo (privado ou fora do ar).");

  const dados = await resposta.json();

  return {
    id,
    titulo: dados.title ?? "",
    autor: dados.author_name ?? "",
    capa: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: link
  };
}

export async function baixar(url) {
  const id = idDe(url);

  if (!id) throw new UserError("Link do YouTube inválido.");

  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `yt-${id}-${Date.now()}.mp4`);
  const link = `https://www.youtube.com/watch?v=${id}`;

  const tentar = (cookies, extra = []) =>
    ytdlp([
      "-f",
      // h264+aac: o zap não toca direito VP9/AV1 em mp4.
      "bv*[height<=720][vcodec^=avc1]+ba[acodec^=mp4a]/b[height<=720][vcodec^=avc1]/bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720]/b",
      "--merge-output-format",
      "mp4",
      // Sem o solver de JS o YouTube entrega só imagens (desafio "n").
      "--js-runtimes",
      "node",
      "--remote-components",
      "ejs:github",
      ...(cookies ? ["--cookies", cookies] : []),
      ...extra,
      "-o",
      arquivo,
      link
    ]);

  const cookies = await cookiesDe("youtube", link).catch(() => null);
  const estrategias = [
    () => tentar(cookies),
    () => tentar(cookies, ["--extractor-args", "youtube:player_client=web_embedded"]),
    () => tentar(cookies, ["--extractor-args", "youtube:player_client=tv_simply"]),
    async () => {
      if (!cookies) throw new UserError("sem cookies");

      await rm(cookies, { force: true });

      return tentar(await cookiesDe("youtube", link));
    }
  ];

  let ultimo = null;

  for (const estrategia of estrategias) {
    try {
      await estrategia();

      return { arquivo, id };
    } catch (erro) {
      ultimo = erro;
    }
  }

  if (cobalt.disponivel()) {
    const dados = await cobalt.baixar(link).catch(() => null);

    if (dados?.arquivo) return { arquivo: dados.arquivo, id, titulo: dados.titulo ?? "" };
  }

  throw ultimo ?? new UserError("Não consegui baixar esse vídeo do YouTube.");
}

const porExtenso = (texto) => {
  const limpo = String(texto ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const numero = Number(limpo.replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", "."));

  if (!Number.isFinite(numero)) return null;

  const fator = /bilh/.test(limpo) ? 1e9 : /milh|\bmi\b/.test(limpo) ? 1e6 : /mil/.test(limpo) ? 1e3 : 1;

  return Math.round(numero * fator);
};

// ytInitialPlayerResponse tem `};` no meio do JSON: recorto pelas chaves.
const extrairObjeto = (html, marca) => {
  const inicio = html.indexOf(marca);

  if (inicio < 0) return null;

  const abre = html.indexOf("{", inicio);

  if (abre < 0) return null;

  let profundidade = 0;
  let texto = false;
  let escape = false;

  for (let indice = abre; indice < html.length; indice += 1) {
    const caractere = html[indice];

    if (texto) {
      if (escape) escape = false;
      else if (caractere === "\\") escape = true;
      else if (caractere === '"') texto = false;

      continue;
    }

    if (caractere === '"') texto = true;
    else if (caractere === "{") profundidade += 1;
    else if (caractere === "}") {
      profundidade -= 1;

      if (!profundidade) return html.slice(abre, indice + 1);
    }
  }

  return null;
};

const acharNo = (no, chave) => {
  if (!no || typeof no !== "object") return null;

  if (Array.isArray(no)) {
    for (const item of no) {
      const achado = acharNo(item, chave);

      if (achado) return achado;
    }

    return null;
  }

  if (no[chave]) return no[chave];

  for (const valor of Object.values(no)) {
    const achado = acharNo(valor, chave);

    if (achado) return achado;
  }

  return null;
};

const textoDe = (no) => (no?.runs ?? []).map((parte) => parte.text ?? "").join("") || no?.simpleText || "";

const safeJson = (texto) => {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
};

const relogio = (segundos) => {
  if (!Number.isFinite(segundos)) return "";

  const total = Math.max(0, Math.round(segundos));
  const horas = Math.floor(total / 3600);
  const minutos = Math.floor((total % 3600) / 60);
  const resto = String(total % 60).padStart(2, "0");

  return horas ? `${horas}:${String(minutos).padStart(2, "0")}:${resto}` : `${minutos}:${resto}`;
};

/** Views, curtidas e duração lidos da própria página do vídeo (rápido, sem yt-dlp). */
export async function detalhes(url) {
  const id = idDe(url);

  if (!id) throw new UserError("Link do YouTube inválido.");

  const link = `https://www.youtube.com/watch?v=${id}`;
  const resposta = await fetch(`${link}&hl=pt&gl=BR`, {
    headers: { "user-agent": UA, "accept-language": "pt-BR,pt;q=0.9" },
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);

  if (!resposta?.ok) return info(link);

  const html = await resposta.text();
  const inicial = safeJson(extrairObjeto(html, "ytInitialData"));
  const player = safeJson(extrairObjeto(html, "ytInitialPlayerResponse"));
  const primario = acharNo(inicial, "videoPrimaryInfoRenderer");
  const secundario = acharNo(inicial, "videoSecondaryInfoRenderer");
  const video = player?.videoDetails;

  const titulo = textoDe(primario?.title) || video?.title || "";
  const autor =
    textoDe(secundario?.owner?.videoOwnerRenderer?.title) || video?.author || "";

  if (!titulo) return info(link);

  const views = porExtenso(textoDe(primario?.viewCount?.videoViewCountRenderer?.viewCount));
  const curtidas = html.match(/com mais ([\d.,]+\s*(?:mil|mi|milh[aã]o|milh[oõ]es)?)\s*pessoas/i)?.[1];
  const segundosVideo = Number(video?.lengthSeconds ?? html.match(/"lengthSeconds":"?(\d+)"?/)?.[1] ?? 0);

  return {
    id,
    titulo,
    autor,
    capa: video?.thumbnail?.thumbnails?.at(-1)?.url ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    url: link,
    views,
    likes: curtidas ? porExtenso(curtidas) : null,
    duracao: segundosVideo ? relogio(segundosVideo) : ""
  };
}

export async function baixarAudio(url) {
  const id = idDe(url);

  if (!id) throw new UserError("Link do YouTube inválido.");

  await mkdir(TMP, { recursive: true });

  const arquivo = path.join(TMP, `yt-audio-${id}-${Date.now()}.mp3`);
  const link = `https://www.youtube.com/watch?v=${id}`;
  const cookies = await cookiesDe("youtube", link).catch(() => null);

  await ytdlp([
    "-x",
    "--audio-format",
    "mp3",
    "--audio-quality",
    "0",
    "--js-runtimes",
    "node",
    "--remote-components",
    "ejs:github",
    ...(cookies ? ["--cookies", cookies] : []),
    "-o",
    arquivo,
    link
  ]);

  return { arquivo, id };
}

export default { buscar, info, detalhes, baixar, baixarAudio, idDe };
