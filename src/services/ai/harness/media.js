// src/services/ai/harness/media.js
// Descrição e obtenção de mídias. O provedor usado não aceita imagens, então o
// padrão é descrever a mídia (tipo, tamanho, legenda) e baixá-la só sob demanda.

const TIPOS = {
  imageMessage: "imagem",
  videoMessage: "video",
  audioMessage: "audio",
  ptvMessage: "video",
  stickerMessage: "figurinha",
  documentMessage: "documento",
  documentWithCaptionMessage: "documento"
};

export const ehMidia = (tipo) => Boolean(TIPOS[tipo]);

const numero = (valor) => (Number.isFinite(Number(valor)) ? Number(valor) : null);

const bytes = (valor) => {
  if (!valor) return null;
  if (valor < 1024) return `${valor}B`;
  if (valor < 1024 * 1024) return `${Math.round(valor / 1024)}KB`;
  return `${(valor / 1024 / 1024).toFixed(1)}MB`;
};

/** Extrai um descritor curto da mídia contida na mensagem. */
export function extrairMidia(parsed) {
  if (!parsed?.message) return null;

  const tipo = parsed.type;
  const nome = TIPOS[tipo];
  if (!nome) return null;

  const no =
    parsed.message?.[tipo] ??
    parsed.message?.documentWithCaptionMessage?.message?.documentMessage ??
    null;

  if (!no) return null;

  return {
    tipo: nome,
    mimetype: no.mimetype ?? null,
    tamanho: numero(no.fileLength),
    duracao: numero(no.seconds),
    legenda: no.caption ?? null,
    nomeArquivo: no.fileName ?? null,
    animado: Boolean(no.isAnimated),
    figurinha: tipo === "stickerMessage"
  };
}

/** Rótulo de uma linha, usado no histórico e na mensagem atual. */
export function rotuloMidia(midia) {
  if (!midia) return "";

  const partes = [midia.tipo];

  if (midia.mimetype) partes.push(midia.mimetype);
  if (midia.tamanho) partes.push(bytes(midia.tamanho));
  if (midia.duracao) partes.push(`${midia.duracao}s`);
  if (midia.nomeArquivo) partes.push(midia.nomeArquivo);
  if (midia.animado) partes.push("animado");

  const cabecalho = `[${partes.join(" · ")}]`;

  return midia.legenda ? `${cabecalho} "${midia.legenda}"` : cabecalho;
}

export const extensaoPorMimetype = (mimetype = "") => {
  const mapa = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp4": "m4a",
    "application/pdf": "pdf"
  };

  return mapa[String(mimetype).split(";")[0]] ?? "bin";
};

export const mimetypePorExtensao = (nome = "") => {
  const mapa = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    mp4: "video/mp4",
    ogg: "audio/ogg",
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    pdf: "application/pdf",
    txt: "text/plain"
  };

  const extensao = String(nome).split(".").pop()?.toLowerCase() ?? "";
  return mapa[extensao] ?? "application/octet-stream";
};

/** Baixa a mídia de um envelope Baileys usando o helper do core. */
export async function baixarMidia(raw, downloadMedia) {
  if (!raw?.message) return { ok: false, motivo: "mensagem sem conteúdo" };

  const resultado = await downloadMedia(raw);

  if (!resultado?.status) {
    return { ok: false, motivo: resultado?.reason ?? "falha ao baixar mídia" };
  }

  return { ok: true, buffer: resultado.buffer, mimetype: resultado.mimetype ?? null };
}

/** Parte multimodal (usada apenas quando o provedor aceita visão). */
export const parteVisao = (buffer, mimetype = "image/jpeg") => ({
  type: "image_url",
  image_url: { url: `data:${mimetype};base64,${buffer.toString("base64")}` }
});

export default extrairMidia;
