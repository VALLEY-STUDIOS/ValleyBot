// src/lib/sticker/index.js
// Comandos s (sticker) e ss (sticker selection) num arquivo só.
// Contém: patch do proto (áudio em figurinha), download, conversão, EXIF,
// slots por usuário e envio.

import config from "../../../config/config.json" with { type: "json" };

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import AdmZip from 'adm-zip';

import {
  prepareWAMessageMedia,
  proto,
  downloadMediaMessage,
  downloadContentFromMessage,
  buildStickerPackMessage,
  generateMessageIDV2
} from 'valley-baileys';

import { buscarMensagem, salvarMensagem } from '../messageCache.js';

const executarArquivo = promisify(execFile);

export const DURACAO_VIDEO_MAX = 10;
export const DURACAO_AUDIO_MAX = 25;
export const PACOTE = 'Valley Studios';
export const AUTOR = 'Valley Studios';

const LIMITE_WEBP = 880 * 1024;
const VISUAL = new Set(['video', 'gif', 'imagem', 'webp']);

// volume médio (dB) acima disso = vídeo "com som" (auto áudio no s)
const LIMIAR_AUDIO_DB = -35;

const AUDIO_STICKER_INNER = Symbol('valleyAudioStickerInner');
const ehCanal = (jid) => /@newsletter$/i.test(String(jid || ''));

// ==========================================
// SLOTS POR USUÁRIO (ss)
// ==========================================

const TTL_SLOT = 15 * 60 * 1000;

const slots =
  globalThis.__valleyStickerSlots ||
  (globalThis.__valleyStickerSlots = new Map());

const tocarSlot = (usuario) => {
  let registro = slots.get(usuario);

  if (!registro) {
    registro = { audio: undefined, media: undefined, timer: null };
    slots.set(usuario, registro);
  }

  if (registro.timer) clearTimeout(registro.timer);

  registro.timer = setTimeout(() => {
    slots.delete(usuario);
  }, TTL_SLOT);

  if (registro.timer?.unref) registro.timer.unref();

  return registro;
};

export const setSlot = (usuario, audio) => {
  const registro = tocarSlot(usuario);

  registro.audio = audio;

  return registro;
};

export const setSlotMedia = (usuario, media) => {
  const registro = tocarSlot(usuario);

  registro.media = media;

  return registro;
};

export const getSlot = (usuario) => slots.get(usuario) || null;

export const clearSlot = (usuario) => {
  const registro = slots.get(usuario);

  if (registro?.timer) clearTimeout(registro.timer);

  slots.delete(usuario);
};

// ==========================================
// PATCH DO PROTOBUF (áudio em figurinha)
// ==========================================

const TAG_AUDIO_STICKER = Buffer.from([0xb2, 0x08]); // Message campo 134
const TAG_STICKER_AUDIO = Buffer.from([0xd2, 0x01]); // StickerMessage campo 26

const lerVarint = (buffer, posicao) => {
  let valor = 0;
  let deslocamento = 0;
  let byte;

  do {
    byte = buffer[posicao++];
    if (byte === undefined) return null;

    valor += (byte & 0x7f) * Math.pow(2, deslocamento);
    deslocamento += 7;
  } while (byte & 0x80);

  return { valor, posicao };
};

const extrairCampo = (buffer, campoProcurado) => {
  let posicao = 0;

  while (posicao < buffer.length) {
    const tag = lerVarint(buffer, posicao);
    if (!tag) return null;

    posicao = tag.posicao;

    const numeroCampo = Math.floor(tag.valor / 8);
    const wireType = tag.valor & 7;

    if (wireType === 0) {
      const lido = lerVarint(buffer, posicao);
      if (!lido) return null;
      posicao = lido.posicao;
    } else if (wireType === 1) {
      posicao += 8;
    } else if (wireType === 2) {
      const tamanho = lerVarint(buffer, posicao);
      if (!tamanho) return null;

      posicao = tamanho.posicao;
      const fim = posicao + tamanho.valor;

      if (fim > buffer.length) return null;

      if (numeroCampo === campoProcurado) {
        return Buffer.from(buffer.subarray(posicao, fim));
      }

      posicao = fim;
    } else if (wireType === 5) {
      posicao += 4;
    } else {
      return null;
    }
  }

  return null;
};

const fatiarBruto = (reader, length) => {
  // chamada interna: receiver já é um Reader posicionado no campo
  if (reader?.buf) {
    const inicio = typeof reader.pos === 'number' ? reader.pos : 0;
    const fim = length === undefined ? reader.len : inicio + length;

    if (
      typeof fim !== 'number' ||
      fim <= inicio ||
      fim > reader.buf.length
    ) {
      return null;
    }

    return reader.buf.subarray(inicio, fim);
  }

  // chamada de topo: receiver ainda é Buffer/Uint8Array cru
  if (reader && typeof reader.length === 'number') {
    if (typeof length === 'number' && length <= reader.length) {
      return reader.subarray(0, length);
    }

    return reader;
  }

  return null;
};

const corrigirProtobuf = (p) => {
  const M = p?.Message;

  if (!M || M.__valleyStickerPatched) return;

  // ---------- ENCODE ----------

  if (M.StickerMessage) {
    const codificarFigurinha = M.StickerMessage.encode;

    M.StickerMessage.encode = function (mensagem, escritor) {
      const audio = mensagem?.audioMessage;

      if (audio && Object.prototype.hasOwnProperty.call(mensagem, 'audioMessage')) {
        delete mensagem.audioMessage;
      }

      const resultado = codificarFigurinha.call(this, mensagem, escritor);

      if (audio && M.AudioMessage) {
        mensagem.audioMessage = audio;

        M.AudioMessage.encode(
          audio,
          resultado.uint32(210).fork()
        ).ldelim();
      }

      return resultado;
    };

    if (typeof M.StickerMessage.fromObject === 'function') {
      const converterFigurinha = M.StickerMessage.fromObject;

      M.StickerMessage.fromObject = function (objeto) {
        const msg = converterFigurinha.call(this, objeto);

        if (objeto?.audioMessage) {
          msg.audioMessage = M.AudioMessage?.fromObject
            ? M.AudioMessage.fromObject(objeto.audioMessage)
            : objeto.audioMessage;
        }

        return msg;
      };
    }
  }

  const codificarMensagem = M.encode;

  M.encode = function (mensagem, escritor) {
    let audioSticker = mensagem?.audioStickerMessage;
    let autoWrap = false;
    let stickerOriginal = null;

    // relayMessage com JSON de figurinha + áudio (sem o wrapper): embrulha
    if (
      !audioSticker &&
      mensagem?.[AUDIO_STICKER_INNER] !== true &&
      mensagem?.stickerMessage?.audioMessage &&
      Object.prototype.hasOwnProperty.call(mensagem, 'stickerMessage')
    ) {
      stickerOriginal = mensagem.stickerMessage;

      const interno = { stickerMessage: stickerOriginal };
      interno[AUDIO_STICKER_INNER] = true;

      audioSticker = { message: interno };
      autoWrap = true;
    }

    if (audioSticker) {
      if (audioSticker?.message && typeof audioSticker.message === 'object') {
        // evita embrulhar o conteúdo interno outra vez
        audioSticker.message[AUDIO_STICKER_INNER] = true;
      }

      delete mensagem.stickerMessage;
      delete mensagem.audioStickerMessage;
    }

    const resultado = codificarMensagem.call(this, mensagem, escritor);

    if (audioSticker && M.FutureProofMessage) {
      mensagem.audioStickerMessage = audioSticker;

      M.FutureProofMessage.encode(
        audioSticker,
        resultado.uint32(1074).fork()
      ).ldelim();
    }

    if (autoWrap) {
      if (stickerOriginal) mensagem.stickerMessage = stickerOriginal;

      delete mensagem.audioStickerMessage;
    }

    return resultado;
  };

  if (typeof M.fromObject === 'function') {
    const converterMensagem = M.fromObject;

    M.fromObject = function (objeto) {
      const msg = converterMensagem.call(this, objeto);

      if (objeto?.audioStickerMessage) {
        const interno =
          objeto.audioStickerMessage.message ||
          objeto.audioStickerMessage;

        if (
          interno?.stickerMessage &&
          objeto.audioStickerMessage.message?.stickerMessage?.audioMessage
        ) {
          interno.stickerMessage.audioMessage =
            objeto.audioStickerMessage.message.stickerMessage.audioMessage;
        }

        msg.audioStickerMessage = { message: interno };

        delete msg.stickerMessage;

        if (interno) {
          Object.setPrototypeOf(msg, interno);
        }
      }

      return msg;
    };
  }

  // ---------- DECODE (recupera o que o proto descarta) ----------

  if (M.StickerMessage && typeof M.StickerMessage.decode === 'function') {
    const decodificarSticker = M.StickerMessage.decode;

    M.StickerMessage.decode = function (reader, length) {
      const bruto = fatiarBruto(reader, length);
      const mensagem = decodificarSticker.call(this, reader, length);

      try {
        if (mensagem && bruto && M.AudioMessage) {
          if (bruto.indexOf(TAG_STICKER_AUDIO) !== -1) {
            const trecho = extrairCampo(bruto, 26);

            if (trecho) {
              mensagem.audioMessage = M.AudioMessage.decode(trecho);
            }
          }
        }
      } catch {}

      return mensagem;
    };
  }

  if (typeof M.decode === 'function') {
    const decodificarMensagem = M.decode;

    M.decode = function (reader, length) {
      const bruto = fatiarBruto(reader, length);
      const mensagem = decodificarMensagem.call(this, reader, length);

      try {
        if (mensagem && bruto && M.FutureProofMessage) {
          if (bruto.indexOf(TAG_AUDIO_STICKER) !== -1) {
            const trecho = extrairCampo(bruto, 134);

            if (trecho) {
              const futuro = M.FutureProofMessage.decode(trecho);

              if (futuro?.message?.stickerMessage) {
                mensagem.audioStickerMessage = futuro;
              }
            }
          }
        }
      } catch {}

      return mensagem;
    };
  }

  // ---------- JSON: expõe o áudio nas mensagens ----------

  if (M.StickerMessage?.prototype?.toJSON) {
    const stickerParaJson = M.StickerMessage.prototype.toJSON;

    M.StickerMessage.prototype.toJSON = function () {
      const objeto = stickerParaJson.call(this) || {};

      if (this.audioMessage) {
        objeto.audioMessage =
          typeof this.audioMessage.toJSON === 'function'
            ? this.audioMessage.toJSON()
            : this.audioMessage;
      }

      return objeto;
    };
  }

  if (M.prototype?.toJSON) {
    const mensagemParaJson = M.prototype.toJSON;

    M.prototype.toJSON = function () {
      const objeto = mensagemParaJson.call(this) || {};

      if (this.stickerMessage && !this.audioStickerMessage) {
        objeto.stickerMessage =
          typeof this.stickerMessage.toJSON === 'function'
            ? this.stickerMessage.toJSON()
            : this.stickerMessage;
      }

      if (this.audioStickerMessage) {
        const interno =
          this.audioStickerMessage.message ||
          this.audioStickerMessage;

        objeto.audioStickerMessage = {
          message:
            interno && typeof interno.toJSON === 'function'
              ? interno.toJSON()
              : interno
        };
      }

      return objeto;
    };
  }

  M.__valleyStickerPatched = true;
};

// aplica no boot, antes de qualquer mensagem ser decodificada
corrigirProtobuf(proto);

// ==========================================
// IDENTIFICAÇÃO DE MÍDIA
// ==========================================

const MIDIA_VAZIA = {
  tipo: null,
  mime: '',
  segundos: 0,
  objeto: null,
  tipoDownload: null,
  animado: false
};

export const desempacotarMensagem = (raw) => {
  let atual = raw;

  for (let i = 0; i < 6 && atual; i++) {
    const proxima =
      atual.associatedChildMessage?.message ||
      atual.audioStickerMessage?.message ||
      atual.ephemeralMessage?.message ||
      atual.viewOnceMessageV2?.message ||
      atual.viewOnceMessageV2Extension?.message ||
      atual.viewOnceMessage?.message ||
      atual.documentWithCaptionMessage?.message ||
      atual.editedMessage?.message;

    if (!proxima) break;

    atual = proxima;
  }

  return atual || {};
};

export const detectarMidia = (no) => {
  if (!no) return { ...MIDIA_VAZIA };

  const conteudo = desempacotarMensagem(no.message || {});

  const tipoMensagem =
    Object.keys(conteudo).find(k =>
      /imageMessage|videoMessage|stickerMessage|audioMessage|documentMessage/i.test(k)
    ) || '';

  const objeto =
    conteudo[tipoMensagem] ||
    no.msg ||
    null;

  const mime = String(objeto?.mimetype || '').toLowerCase();
  const segundos = Number(objeto?.seconds || 0);
  const ehGif = /gif/i.test(mime) || Boolean(objeto?.gifPlayback);

  if (/videoMessage/i.test(tipoMensagem) || /^video\//i.test(mime)) {
    return {
      tipo: ehGif ? 'gif' : 'video',
      mime: mime || 'video/mp4',
      segundos,
      objeto,
      tipoDownload: 'video',
      animado: true
    };
  }

  if (/image\/gif/i.test(mime)) {
    return {
      tipo: 'gif',
      mime,
      segundos: 0,
      objeto,
      tipoDownload: 'image',
      animado: true
    };
  }

  if (/stickerMessage/i.test(tipoMensagem) || /webp/i.test(mime)) {
    return {
      tipo: 'webp',
      mime: 'image/webp',
      segundos,
      objeto,
      tipoDownload: 'sticker',
      animado: Boolean(objeto?.isAnimated)
    };
  }

  if (/imageMessage/i.test(tipoMensagem) || /^image\//i.test(mime)) {
    return {
      tipo: 'imagem',
      mime: mime || 'image/jpeg',
      segundos: 0,
      objeto,
      tipoDownload: 'image',
      animado: false
    };
  }

  if (
    /audioMessage/i.test(tipoMensagem) ||
    /audio|ogg|opus|mpeg|mp3|wav|m4a|aac/i.test(mime)
  ) {
    return {
      tipo: 'audio',
      mime: mime || 'audio/mpeg',
      segundos,
      objeto,
      tipoDownload: 'audio',
      animado: false
    };
  }

  return { ...MIDIA_VAZIA };
};

export const obterContexto = (raw) => {
  const m = raw?.message || {};

  return (
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    m.stickerMessage?.contextInfo ||
    m.audioMessage?.contextInfo ||
    {}
  );
};

export const mensagemCitada = (raw) => {
  const contexto = obterContexto(raw);

  if (!contexto?.quotedMessage) return null;

  return {
    key: {
      remoteJid: raw?.key?.remoteJid,
      id: contexto.stanzaId,
      participant: contexto.participant,
      fromMe: false
    },
    message: contexto.quotedMessage,
    chat: raw?.key?.remoteJid,
    sender: contexto.participant
  };
};

export const midiaDoProprio = (raw) => ({
  no: { key: raw?.key, message: raw?.message },
  dados: detectarMidia({ key: raw?.key, message: raw?.message })
});

// ==========================================
// DOWNLOAD
// ==========================================

export async function baixarMidia(sock, from, no, dados) {
  if (!no || !dados) return null;

  if (dados.objeto && dados.tipoDownload) {
    try {
      const fluxo = await downloadContentFromMessage(
        dados.objeto,
        dados.tipoDownload
      );

      const partes = [];

      for await (const parte of fluxo) {
        partes.push(parte);
      }

      const buffer = Buffer.concat(partes);

      if (buffer.length) return buffer;
    } catch (e) {
      console.log('[STICKER] Primeiro download falhou:', e.message);
    }
  }

  try {
    const sintetica = {
      key: no.key || {
        remoteJid: from,
        id: '0'
      },
      message: no.message
    };

    const buffer = await downloadMediaMessage(
      sintetica,
      'buffer',
      {},
      {
        logger: {
          info: () => {},
          error: () => {},
          warn: () => {}
        },
        reuploadRequest: sock.updateMediaMessage
      }
    );

    if (buffer?.length) return buffer;
  } catch {}

  return null;
}

// ==========================================
// EXIF
// ==========================================

const criarExif = (nomePacote, autor, extras = {}) => {
  const dados = {
    'sticker-pack-id': String(extras.packId || 'com.valleystudios.sticker'),
    'sticker-pack-name': String(nomePacote ?? PACOTE),
    'sticker-pack-publisher': String(autor ?? AUTOR),
    emojis: Array.isArray(extras.emojis) && extras.emojis.length
      ? extras.emojis
      : ['🎭']
  };

  if (extras.fromUserCreatedPack) {
    dados['is-from-user-created-pack'] = 1;
  }

  const atributo = Buffer.from([
    0x49, 0x49, 0x2a, 0x00,
    0x08, 0x00, 0x00, 0x00,
    0x01, 0x00, 0x41, 0x57,
    0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00,
    0x00, 0x00
  ]);

  const json = Buffer.from(JSON.stringify(dados), 'utf-8');
  const exif = Buffer.concat([atributo, json]);

  exif.writeUIntLE(json.length, 14, 4);

  return exif;
};

const inserirExifWebp = (buffer, exif) => {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 16 ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return buffer;
  }

  const partes = [];
  let deslocamento = 12;
  let possuiVp8x = false;
  let animado = false;

  while (deslocamento + 8 <= buffer.length) {
    const id = buffer.toString('ascii', deslocamento, deslocamento + 4);
    const tamanho = buffer.readUInt32LE(deslocamento + 4);

    const fim = Math.min(
      buffer.length,
      deslocamento + 8 + tamanho + (tamanho % 2)
    );

    const parte = Buffer.from(buffer.subarray(deslocamento, fim));

    if (id === 'VP8X') possuiVp8x = true;
    if (id === 'ANIM' || id === 'ANMF') animado = true;

    if (id !== 'EXIF') {
      partes.push({ id, buffer: parte });
    }

    deslocamento = fim;
  }

  if (!possuiVp8x) {
    const vp8x = Buffer.alloc(18);

    vp8x.write('VP8X', 0, 4, 'ascii');
    vp8x.writeUInt32LE(10, 4);
    vp8x[8] = 0x18;
    vp8x.writeUIntLE(511, 12, 3);
    vp8x.writeUIntLE(511, 15, 3);

    partes.unshift({ id: 'VP8X', buffer: vp8x });
  } else {
    const item = partes.find(p => p.id === 'VP8X');

    if (item && item.buffer.length >= 18) {
      item.buffer[8] |= 0x08;

      if (animado) item.buffer[8] |= 0x02;
    }
  }

  const cabecalhoExif = Buffer.alloc(8);

  cabecalhoExif.write('EXIF', 0, 4, 'ascii');
  cabecalhoExif.writeUInt32LE(exif.length, 4);

  const preenchimento = exif.length % 2
    ? Buffer.from([0])
    : Buffer.alloc(0);

  partes.push({
    id: 'EXIF',
    buffer: Buffer.concat([cabecalhoExif, exif, preenchimento])
  });

  const corpo = Buffer.concat(partes.map(p => p.buffer));

  const cabecalho = Buffer.alloc(12);

  cabecalho.write('RIFF', 0, 4, 'ascii');
  cabecalho.writeUInt32LE(corpo.length + 4, 4);
  cabecalho.write('WEBP', 8, 4, 'ascii');

  return Buffer.concat([cabecalho, corpo]);
};

export async function adicionarExif(buffer, pacote = PACOTE, autor = AUTOR, extras = {}) {
  const exif = criarExif(pacote, autor, extras);

  try {
    const modulo = await import('node-webpmux');
    const WebpImage =
      modulo.default?.Image ||
      modulo.Image ||
      modulo.default;

    if (WebpImage) {
      const imagem = new WebpImage();

      await imagem.load(buffer);

      imagem.exif = exif;

      return await imagem.save(null);
    }
  } catch {}

  return inserirExifWebp(buffer, exif);
}

export const figurinhaAnimada = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) return false;

  if (
    buffer.toString('ascii', 12, 16) === 'VP8X' &&
    (buffer[20] & 0x02) !== 0
  ) {
    return true;
  }

  return buffer.includes(Buffer.from('ANIM'));
};

// ==========================================
// CONVERSÃO DE VÍDEO / GIF
// ==========================================

const FILTROS_ENQUADRE = {
  encaixar: 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512',
  forcar: 'scale=512:512',
  barras: 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black'
};

const arquivoTemp = (prefixo, ext) =>
  path.join(
    os.tmpdir(),
    `${prefixo}_${crypto.randomBytes(6).toString('hex')}.${ext}`
  );

const duracaoArquivo = async (arquivo) => {
  try {
    const { stdout } = await executarArquivo('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=nw=1:nk=1',
      arquivo
    ]);

    const valor = Number(String(stdout).trim());

    return Number.isFinite(valor) ? valor : 0;
  } catch {
    return 0;
  }
};

export async function converterVideoWebp(buffer, {
  enquadre = 'encaixar',
  acelerar = false,
  ext = 'mp4'
} = {}) {
  const entrada = arquivoTemp('sticker_in', ext);
  const saida = arquivoTemp('sticker_out', 'webp');

  const enquadreFiltro =
    FILTROS_ENQUADRE[enquadre] || FILTROS_ENQUADRE.encaixar;

  try {
    await fs.writeFile(entrada, buffer);

    const duracao = await duracaoArquivo(entrada);

    const fator =
      acelerar && duracao > DURACAO_VIDEO_MAX
        ? duracao / DURACAO_VIDEO_MAX
        : 1;

    const perfis = [
      [12, 50],
      [10, 40],
      [8, 30],
      [6, 22],
      [5, 16]
    ];

    let resultado = null;

    for (const [fps, qualidade] of perfis) {
      const filtros = [];

      if (fator > 1.001) {
        filtros.push(`setpts=PTS/${fator.toFixed(3)}`);
      }

      filtros.push(`fps=${fps}`);
      filtros.push(enquadreFiltro);
      filtros.push('format=bgra');
      filtros.push('setsar=1');

      await executarArquivo('ffmpeg', [
        '-y',
        '-i', entrada,
        '-t', String(DURACAO_VIDEO_MAX),
        '-vf', filtros.join(','),
        '-c:v', 'libwebp',
        '-lossless', '0',
        '-compression_level', '6',
        '-q:v', String(qualidade),
        '-loop', '0',
        '-preset', 'picture',
        '-an',
        '-fps_mode', 'passthrough',
        saida
      ]);

      resultado = await fs.readFile(saida);

      if (resultado.length <= LIMITE_WEBP) break;
    }

    return { buffer: resultado, acelerarFator: fator };
  } finally {
    await fs.unlink(entrada).catch(() => {});
    await fs.unlink(saida).catch(() => {});
  }
}

// ==========================================
// CONVERSÃO DE IMAGEM / GIF (sharp + ffmpeg)
// ==========================================

const filtroSharp = (imagem, enquadre) => {
  if (enquadre === 'forcar') {
    return imagem.resize(512, 512, { fit: 'fill' });
  }

  if (enquadre === 'barras') {
    return imagem.resize(512, 512, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 1 }
    });
  }

  return imagem.resize(512, 512, { fit: 'cover' });
};

export async function converterImagemWebp(buffer, enquadre = 'encaixar') {
  try {
    const { default: sharp } = await import('sharp');

    let ultimo = null;

    for (const qualidade of [82, 70, 60, 50, 42]) {
      const imagem = filtroSharp(
        sharp(buffer, { animated: true, limitInputPixels: false }),
        enquadre
      );

      ultimo = await imagem.webp({ quality: qualidade }).toBuffer();

      if (ultimo.length <= LIMITE_WEBP) break;
    }

    return ultimo;
  } catch {
    return null;
  }
}

export async function converterImagemFfmpeg(buffer, enquadre = 'encaixar') {
  const entrada = arquivoTemp('sticker_img', 'img');
  const saida = arquivoTemp('sticker_img', 'webp');

  const enquadreFiltro =
    FILTROS_ENQUADRE[enquadre] || FILTROS_ENQUADRE.encaixar;

  try {
    await fs.writeFile(entrada, buffer);

    await executarArquivo('ffmpeg', [
      '-y',
      '-i', entrada,
      '-vf', enquadreFiltro,
      '-c:v', 'libwebp',
      '-lossless', '0',
      '-q:v', '80',
      '-an',
      saida
    ]);

    return await fs.readFile(saida);
  } finally {
    await fs.unlink(entrada).catch(() => {});
    await fs.unlink(saida).catch(() => {});
  }
}

// ==========================================
// MONTAGEM DO VISUAL
// ==========================================

export async function prepararVisual(sock, from, no, dados, {
  enquadre = 'encaixar',
  acelerar = false
} = {}) {
  const buffer = await baixarMidia(sock, from, no, dados);

  if (!buffer?.length) {
    throw new Error('Não foi possível baixar a mídia.');
  }

  if (dados.tipo === 'webp') {
    return {
      buffer: await adicionarExif(buffer),
      animado: Boolean(dados.animado) || figurinhaAnimada(buffer),
      acelerarFator: 1,
      original: buffer
    };
  }

  if (dados.tipo === 'imagem') {
    const webp =
      (await converterImagemWebp(buffer, enquadre)) ??
      (await converterImagemFfmpeg(buffer, enquadre));

    return {
      buffer: await adicionarExif(webp),
      animado: figurinhaAnimada(webp),
      acelerarFator: 1,
      original: buffer
    };
  }

  if (dados.tipo === 'gif' && dados.tipoDownload === 'image') {
    const webp = await converterImagemWebp(buffer, enquadre);

    if (webp) {
      return {
        buffer: await adicionarExif(webp),
        animado: figurinhaAnimada(webp),
        acelerarFator: 1,
        original: buffer
      };
    }
  }

  // vídeo ou gif em formato de vídeo
  const convertido = await converterVideoWebp(buffer, {
    enquadre,
    acelerar,
    ext: dados.tipo === 'gif' ? 'gif' : 'mp4'
  });

  return {
    buffer: await adicionarExif(convertido.buffer),
    animado: true,
    acelerarFator: convertido.acelerarFator,
    original: buffer
  };
}

// ==========================================
// ÁUDIO
// ==========================================

const extensaoDoAudio = (mime = '') => {
  if (/ogg|opus/i.test(mime)) return 'ogg';
  if (/mp4|m4a|aac/i.test(mime)) return 'm4a';
  if (/wav/i.test(mime)) return 'wav';
  return 'mp3';
};

export const extensaoAudio = extensaoDoAudio;

const obterDuracao = (stderr) => {
  const encontrados = [
    ...String(stderr || '').matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)
  ];

  if (!encontrados.length) return 0;

  const ultimo = encontrados[encontrados.length - 1];

  const segundos =
    Number(ultimo[1]) * 3600 +
    Number(ultimo[2]) * 60 +
    Number(ultimo[3]);

  return Number.isFinite(segundos) ? segundos : 0;
};

const criarFormaOnda = (buffer, tamanho = 64) => {
  const onda = Buffer.alloc(tamanho);

  for (let i = 0; i < tamanho; i++) {
    const byte = buffer?.length
      ? buffer[(i * 19 + 7) % buffer.length]
      : i * 11;

    onda[i] = 18 + (byte % 76);
  }

  return onda;
};

const atempoChain = (fator) => {
  const partes = [];
  let resto = fator;

  while (resto > 2) {
    partes.push('atempo=2');
    resto /= 2;
  }

  if (resto > 1.001) partes.push(`atempo=${resto.toFixed(3)}`);

  return partes.join(',');
};

export async function converterAudio(buffer, extensao = 'mp3', opcoes = {}) {
  const {
    duracaoMaxima = DURACAO_AUDIO_MAX,
    acelerarFator = 1
  } = opcoes;

  const entrada = arquivoTemp('sticker_audio', extensao);
  const saida = arquivoTemp('sticker_audio', 'ogg');

  try {
    await fs.writeFile(entrada, buffer);

    const filtros = ['aresample=48000,asetpts=N/SR/TB'];

    if (acelerarFator > 1.001) {
      filtros.push(atempoChain(acelerarFator));
    }

    const resultado = await executarArquivo('ffmpeg', [
      '-y',
      '-i', entrada,
      '-vn',
      '-map', '0:a:0',
      '-t', String(duracaoMaxima),
      '-af', filtros.join(','),
      '-c:a', 'libopus',
      '-b:a', '48k',
      '-vbr', 'on',
      '-compression_level', '10',
      '-ac', '1',
      '-ar', '48000',
      '-application', 'audio',
      '-avoid_negative_ts', 'make_zero',
      '-f', 'ogg',
      saida
    ]);

    const ogg = await fs.readFile(saida);

    if (!ogg || ogg.length < 200) {
      throw new Error('O arquivo de áudio está vazio ou muito curto.');
    }

    return {
      buffer: ogg,
      segundos: obterDuracao(resultado.stderr)
    };
  } finally {
    await fs.unlink(entrada).catch(() => {});
    await fs.unlink(saida).catch(() => {});
  }
}

export async function criarMensagemAudio(sock, buffer, extensao, segundosFallback = 0, jid = null, opcoes = {}) {
  const convertido = await converterAudio(buffer, extensao, opcoes);

  const preparado = await prepareWAMessageMedia(
    {
      audio: convertido.buffer,
      mimetype: 'audio/ogg; codecs=opus',
      ptt: true
    },
    {
      upload: sock.waUploadToServer,
      jid
    }
  );

  const segundos =
    convertido.segundos > 0
      ? convertido.segundos
      : segundosFallback > 0
        ? segundosFallback
        : 5;

  const audio = preparado.audioMessage;

  audio.seconds = Math.max(
    1,
    Math.min(DURACAO_AUDIO_MAX, Math.round(segundos))
  );

  audio.ptt = true;
  audio.mimetype = 'audio/ogg; codecs=opus';

  if (!audio.waveform || !audio.waveform.length) {
    audio.waveform = criarFormaOnda(convertido.buffer);
  }

  return audio;
}

// ==========================================
// VOLUME (auto áudio em vídeo)
// ==========================================

export async function medirVolume(buffer, ext = 'mp4', duracao = DURACAO_VIDEO_MAX) {
  const entrada = arquivoTemp('sticker_db', ext);

  try {
    await fs.writeFile(entrada, buffer);

    const { stderr } = await executarArquivo('ffmpeg', [
      '-hide_banner',
      '-t', String(duracao),
      '-i', entrada,
      '-vn',
      '-af', 'volumedetect',
      '-f', 'null',
      '-'
    ]);

    const media = String(stderr || '').match(/mean_volume:\s*(-?[\d.]+)\s*dB/i);

    return media ? Number(media[1]) : -Infinity;
  } catch {
    return -Infinity;
  } finally {
    await fs.unlink(entrada).catch(() => {});
  }
}

// ==========================================
// ENVIO
// ==========================================

export async function enviarSticker(sock, from, info, visual, audio = null) {
  if (!audio) {
    const enviada = await sock.sendMessage(
      from,
      { sticker: visual.buffer },
      ehCanal(from) ? undefined : { quoted: info }
    );

    if (enviada?.key?.id) salvarMensagem(enviada);

    return;
  }

  const preparado = await prepareWAMessageMedia(
    {
      sticker: visual.buffer,
      isAnimated: Boolean(visual.animado)
    },
    {
      upload: sock.waUploadToServer,
      jid: from
    }
  );

  preparado.stickerMessage.isAnimated = Boolean(visual.animado);
  preparado.stickerMessage.audioMessage = audio;

  const mensagemFinal = {
    __proto__: preparado,
    audioStickerMessage: {
      message: preparado
    },
    messageContextInfo: {
      messageSecret: crypto.randomBytes(32)
    }
  };

  // relayMessage não gera echo para o próprio bot: guardamos no histórico
  const messageId = generateMessageIDV2(sock.user?.id);

  await sock.relayMessage(from, mensagemFinal, { messageId });

  salvarMensagem({
    key: {
      remoteJid: from,
      fromMe: true,
      id: messageId
    },
    message: mensagemFinal,
    pushName: sock.user?.name,
    messageTimestamp: Math.floor(Date.now() / 1000)
  });
}

// ==========================================
// MODOS
// ==========================================

const normalizar = (texto) =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export const parseModos = (texto, padrao = {}) => {
  const tokens = normalizar(texto).split(/\s+/).filter(Boolean);

  let enquadre = padrao.enquadre ?? 'encaixar';
  let acelerar = padrao.acelerar ?? false;

  for (const token of tokens) {
    if (token === 'acelerar') {
      acelerar = true;
    } else if (token === 'cortar') {
      acelerar = false;
    } else if (token === 'forcar') {
      enquadre = 'forcar';
    } else if (token === 'barras') {
      enquadre = 'barras';
    } else if (token === 'encaixar' || token === 'encaixe') {
      enquadre = 'encaixar';
    }
  }

  return { enquadre, acelerar };
};

// ==========================================
// HELP
// ==========================================

export const textoAjuda = (prefixo = '¥') => {
  const p = prefixo;

  return (
    `✦ *VALLEY STICKERS* ✦\n` +
    `> figurinhas por *Valley Studios*\n\n` +
    `╭─「 *${p}s — direto* 」\n` +
    `│ Envie ou marque imagem, vídeo, GIF ou sticker.\n` +
    `│ • com áudio marcado (ou no slot) → com áudio\n` +
    `│ • sem áudio → figurinha comum\n` +
    `│ • vídeo com som e sem args → extrai áudio\n` +
    `│ • ${p}s video → usa o áudio do vídeo marcado\n` +
    `│ • legenda também vale: foto + "${p}s"\n` +
    `╰───────────────\n\n` +
    `╭─「 *${p}ss — seleção* 」\n` +
    `│ 1. ${p}ss 1 marcando um áudio\n` +
    `│ 2. ${p}ss 2 marcando a mídia\n` +
    `│ 3. ${p}ss build → monta e envia\n` +
    `│ 4. ${p}ss buildjson → monta e envia o JSON como texto\n` +
    `│ • ${p}ss 1 null → build sem áudio\n` +
    `│ • ${p}ss 2, build e buildjson aceitam modo\n` +
    `│ • atalhos: ${p}ss1 · ${p}ss2 · ${p}s1 · ${p}s2 · ${p}sbuild\n` +
    `│ • slots são por usuário, expiram em 15 min\n` +
    `╰───────────────\n\n` +
    `╭─「 *${p}s rename* 」\n` +
    `│ Marque uma figurinha (com/sem áudio):\n` +
    `│ ${p}s rename BY|Reizon\n` +
    `│ FROM|Valley\n` +
    `│ • antes do | → pacote (escuro)\n` +
    `│ • depois do | → autor (claro)\n` +
    `│ • ${p}s renamepack → renomeia o pacote todo\n` +
    `│ • ${p}s save → salva os arquivos da marcada\n` +
    `╰───────────────\n\n` +
    `╭─「 *modos* 」\n` +
    `│ ${p}s acelerar → acelera p/ caber em ${DURACAO_VIDEO_MAX}s\n` +
    `│ ${p}s encaixar → corta e preenche (padrão)\n` +
    `│ ${p}s forcar → estica\n` +
    `│ ${p}s barras → mantém proporção com barras\n` +
    `│ vídeos/GIFs são cortados em ${DURACAO_VIDEO_MAX}s\n` +
    `╰───────────────\n\n` +
    `*exemplos:*\n` +
    `• ${p}s (marcando uma foto)\n` +
    `• ${p}s acelerar (marcando um vídeo)\n` +
    `• ${p}ss 1 (marcando áudio) → ${p}ss 2 (marcando foto) → ${p}ss build\n` +
    `• ${p}ss 1 null → ${p}ss 2 (marcando foto) → ${p}ss build`
  );
};

// ==========================================
// COMANDOS
// ==========================================

const responder = (ctx, texto) => {
  const from = ctx.chat.id;

  if (!ehCanal(from)) {
    return ctx.actions.text(String(texto)).send();
  }

  // canais (@newsletter) não usam quoted
  return ctx.sock.sendMessage(from, { text: String(texto) });
};
const reagir = (ctx, emoji) => ctx.actions.react(emoji).send();

const dadosDoUsuario = (ctx) =>
  ctx.sender?.id ||
  ctx.chat.id;

const resolverAudio = async (ctx, sock, from, sender, citada, dadosCitada) => {
  if (citada && dadosCitada?.tipo === 'audio') {
    const buffer = await baixarMidia(sock, from, citada, dadosCitada);

    if (buffer?.length) {
      return {
        audio: {
          buffer,
          mimetype: dadosCitada.mime,
          segundos: dadosCitada.segundos
        },
        origem: 'citado'
      };
    }
  }

  const slot = getSlot(sender);

  if (slot?.audio) {
    return { audio: slot.audio, origem: 'slot' };
  }

  return { audio: null, origem: null };
};

const montarVisual = (ctx) => {
  const info = ctx.raw;

  const proprio = midiaDoProprio(info);
  const citada = mensagemCitada(info);
  const dadosCitada = citada ? detectarMidia(citada) : { ...MIDIA_VAZIA };

  const visualProprio = VISUAL.has(proprio.dados.tipo) ? proprio : null;

  const visualCitado =
    citada && VISUAL.has(dadosCitada.tipo)
      ? { no: citada, dados: dadosCitada }
      : null;

  return {
    visual: visualProprio || visualCitado,
    citada,
    dadosCitada
  };
};

const textoAjudaRename = (prefixo = '¥') => {
  const p = prefixo;

  return (
    `✦ *RENOMEAR FIGURINHA* ✦\n` +
    `Marque um sticker (com ou sem áudio) e mande:\n\n` +
    `${p}s rename BY|Reizon\n` +
    `FROM|Valley\n\n` +
    `• antes do *|* → nome do pacote (parte escura)\n` +
    `• depois do *|* → autor (parte clara)\n` +
    `• várias linhas são juntadas\n` +
    `• aceita *${p}s renomear* também`
  );
};

export const parseDescricao = (corpo) => {
  const pacotes = [];
  const autores = [];

  for (const linha of String(corpo || '').split(/\r?\n/)) {
    const limpa = linha.trim();

    if (!limpa) continue;

    const posicao = limpa.indexOf('|');

    if (posicao === -1) {
      pacotes.push(limpa);
      continue;
    }

    const esquerda = limpa.slice(0, posicao).trim();
    const direita = limpa.slice(posicao + 1).trim();

    if (esquerda) pacotes.push(esquerda);
    if (direita) autores.push(direita);
  }

  return {
    pacote: pacotes.join(' ').trim(),
    autor: autores.join(' ').trim()
  };
};

// pacote marcado: histórico primeiro, quoted como fallback
export const localizarPack = (info, from) => {
  const contexto = obterContexto(info);
  const idMarcado = contexto?.stanzaId;

  if (idMarcado) {
    const salva = buscarMensagem({
      id: idMarcado,
      jid: info?.key?.remoteJid ?? from
    });

    if (salva?.message) {
      const conteudo = desempacotarMensagem(salva.message);

      if (conteudo.stickerPackMessage) return conteudo.stickerPackMessage;
    }
  }

  const citada = mensagemCitada(info);

  if (citada?.message) {
    const conteudo = desempacotarMensagem(citada.message);

    if (conteudo.stickerPackMessage) return conteudo.stickerPackMessage;
  }

  return null;
};

// renomeia cada figurinha do ZIP do pacote e devolve o material pronto
export const renomearPackZip = async (zipBuffer, pack, pacote, autor, packId) => {
  const zip = new AdmZip(Buffer.from(zipBuffer));
  const entradas = new Map();

  for (const entrada of zip.getEntries()) {
    entradas.set(entrada.entryName.split('/').pop(), entrada);
  }

  const stickers = [];

  for (const meta of pack.stickers || []) {
    const nome = String(meta.fileName || '').split('/').pop();
    const entrada = entradas.get(nome);

    if (!entrada) continue;

    let data = entrada.getData();
    const ehWas = meta.mimetype === 'application/was' || /\.was$/i.test(nome);

    if (!ehWas) {
      data = await adicionarExif(data, pacote, autor, {
        packId,
        emojis: meta.emojis,
        fromUserCreatedPack: true
      });
    }

    stickers.push({
      data,
      emojis: meta.emojis || [],
      accessibilityLabel: meta.accessibilityLabel || '',
      isAnimated: meta.isAnimated,
      isLottie: meta.isLottie
    });
  }

  if (!stickers.length) {
    throw new Error('Nenhuma figurinha encontrada no pacote.');
  }

  const nomeCapa = String(pack.trayIconFileName || '').split('/').pop();
  const capa = (nomeCapa && entradas.get(nomeCapa)?.getData()) || stickers[0].data;

  return { stickers, cover: capa };
};

// histórico primeiro (o quoted perde o áudio), quoted como fallback
export const localizarFigurinhaRename = (info, from) => {
  const contexto = obterContexto(info);
  const idMarcado = contexto?.stanzaId;
  const citada = mensagemCitada(info);

  if (idMarcado) {
    const salva = buscarMensagem({
      id: idMarcado,
      jid: info?.key?.remoteJid ?? from
    });

    if (salva?.message) {
      const dadosSalvos = detectarMidia({
        key: salva.key,
        message: salva.message
      });

      if (dadosSalvos.tipo === 'webp') {
        return { no: salva, dados: dadosSalvos, origem: 'cache' };
      }
    }
  }

  if (citada) {
    const dadosCitados = detectarMidia(citada);

    if (dadosCitados.tipo === 'webp') {
      return { no: citada, dados: dadosCitados, origem: 'quoted' };
    }
  }

  return null;
};

const executarRename = async (ctx, prefixo, texto) => {
  const sock = ctx.sock;
  const from = ctx.chat.id;
  const info = ctx.raw;

  const corpo = texto.replace(/^(rename|renomear)\b/i, '').trim();
  const primeiraLinha = corpo.split(/\r?\n/)[0]?.trim() || '';

  if (!corpo || /^(help|ajuda|\?)$/i.test(primeiraLinha)) {
    return responder(ctx, textoAjudaRename(prefixo));
  }

  const { pacote, autor } = parseDescricao(corpo);

  if (!pacote && !autor) {
    return responder(ctx, textoAjudaRename(prefixo));
  }

  const origem = localizarFigurinhaRename(info, from);

  if (!origem) {
    return responder(
      ctx,
      `Marque uma figurinha para renomear.\n` +
      `Use *${prefixo}s rename help* para ver o formato.`
    );
  }

  const { no, dados } = origem;

  await reagir(ctx, '⏳');

  try {
    const buffer = await baixarMidia(sock, from, no, dados);

    if (!buffer?.length) {
      throw new Error('Não consegui baixar a figurinha.');
    }

    const comExif = await adicionarExif(buffer, pacote, autor);

    const visual = {
      buffer: comExif,
      animado: Boolean(dados.animado) || figurinhaAnimada(buffer)
    };

    // áudio embutido (recuperado do histórico/decode)
    const audio = dados.objeto?.audioMessage ?? null;

    await enviarSticker(sock, from, info, visual, audio);

    await reagir(ctx, '✅');
  } catch (e) {
    console.error('[STICKER rename]', e);
    await reagir(ctx, '❌');
    await responder(ctx, 'Erro ao renomear a figurinha.');
  }
};

const textoAjudaRenamePack = (prefixo = '¥') => {
  const p = prefixo;

  return (
    `✦ *RENOMEAR PACOTE* ✦\n` +
    `Marque um pacote de figurinhas e mande:\n\n` +
    `${p}s renamepack BY|Reizon\n` +
    `FROM|Valley\n\n` +
    `• antes do *|* → nome do pacote (parte escura)\n` +
    `• depois do *|* → autor (parte clara)\n` +
    `• renomeia o pacote e o EXIF de todas as figurinhas\n` +
    `• envia o pacote renomeado de volta`
  );
};

export const executarRenamePack = async (ctx, prefixo, texto) => {
  const sock = ctx.sock;
  const from = ctx.chat.id;
  const info = ctx.raw;

  const corpo = texto.replace(/^(renamepack|renomearpack)\b/i, '').trim();
  const primeiraLinha = corpo.split(/\r?\n/)[0]?.trim() || '';

  if (!corpo || /^(help|ajuda|\?)$/i.test(primeiraLinha)) {
    return responder(ctx, textoAjudaRenamePack(prefixo));
  }

  const { pacote, autor } = parseDescricao(corpo);

  if (!pacote && !autor) {
    return responder(ctx, textoAjudaRenamePack(prefixo));
  }

  const pack = localizarPack(info, from);

  if (!pack) {
    return responder(
      ctx,
      `Marque um pacote de figurinhas para renomear.\n` +
      `Use *${prefixo}s renamepack help* para ver o formato.`
    );
  }

  await reagir(ctx, '⏳');

  try {
    const fluxo = await downloadContentFromMessage(pack, 'sticker-pack');
    const partes = [];

    for await (const parte of fluxo) partes.push(parte);

    const zipBuffer = Buffer.concat(partes);
    const packId = crypto.randomUUID();

    const { stickers, cover } = await renomearPackZip(
      zipBuffer,
      pack,
      pacote,
      autor,
      packId
    );

    const mensagemPack = await buildStickerPackMessage(
      {
        stickers,
        cover,
        name: pacote,
        publisher: autor,
        packId,
        description: pack.packDescription || ''
      },
      {
        upload: (arquivo, opcoes) => sock.waUploadToServer(
          arquivo,
          ehCanal(from) ? { ...opcoes, newsletter: true } : opcoes
        )
      }
    );

    // mantém o hash de imagem original (capa não muda)
    if (pack.imageDataHash) {
      mensagemPack.imageDataHash = pack.imageDataHash;
    }

    await sock.relayMessage(from, {
      messageContextInfo: {
        messageSecret: crypto.randomBytes(32)
      },
      stickerPackMessage: mensagemPack
    }, {});

    await reagir(ctx, '✅');
  } catch (e) {
    console.error('[STICKER renamepack]', e);
    await reagir(ctx, '❌');
    await responder(ctx, 'Erro ao renomear o pacote.');
  }
};

const serializarSave = (valor) => {
  try {
    return JSON.stringify(valor, (chave, v) => {
      if (typeof v === 'bigint') return v.toString();

      if (v && typeof v === 'object' &&
        typeof v.low === 'number' && typeof v.high === 'number') {
        return v.toString();
      }

      if (v && v.type === 'Buffer' && Array.isArray(v.data)) {
        return Buffer.from(v.data).toString('base64');
      }

      return v;
    }, 2);
  } catch {
    return '{}';
  }
};

// salva os arquivos da mensagem marcada em data/tmp/dumps/<id>/
export const executarSave = async (ctx, prefixo) => {
  const sock = ctx.sock;
  const from = ctx.chat.id;
  const info = ctx.raw;

  const contexto = obterContexto(info);
  const idMarcado = contexto?.stanzaId;

  let base = null;

  if (idMarcado) {
    const salva = buscarMensagem({
      id: idMarcado,
      jid: info?.key?.remoteJid ?? from
    });

    if (salva?.message) base = salva;
  }

  if (!base) {
    const citada = mensagemCitada(info);

    if (citada?.message) {
      base = { key: citada.key, message: citada.message };
    }
  }

  if (!base?.message) {
    return responder(ctx, 'Marque uma mensagem para eu salvar os arquivos.');
  }

  await reagir(ctx, '⏳');

  const idSeguro = String(base.key?.id || 'msg').replace(/[^a-zA-Z0-9_-]/g, '_');

  const pasta = path.join(
    process.cwd(),
    'more',
    'tmp',
    'dumps',
    `${idSeguro}-${Date.now()}`
  );

  try {
    await fs.mkdir(pasta, { recursive: true });

    const conteudo = desempacotarMensagem(base.message);
    const arquivos = [];

    await fs.writeFile(
      path.join(pasta, 'message.json'),
      serializarSave(base),
      'utf8'
    );
    arquivos.push('message.json');

    const pack = conteudo.stickerPackMessage;

    if (pack) {
      const fluxo = await downloadContentFromMessage(pack, 'sticker-pack');
      const partes = [];

      for await (const parte of fluxo) partes.push(parte);

      const zipBuffer = Buffer.concat(partes);

      await fs.writeFile(path.join(pasta, 'pack.zip'), zipBuffer);
      arquivos.push(`pack.zip (${zipBuffer.length})`);

      const zip = new AdmZip(zipBuffer);

      for (const entrada of zip.getEntries()) {
        const nome = path.basename(entrada.entryName);

        await fs.writeFile(path.join(pasta, nome), entrada.getData());
        arquivos.push(nome);
      }
    } else {
      const dados = detectarMidia({ key: base.key, message: base.message });

      if (dados.tipo) {
        const buffer = await baixarMidia(sock, from, base, dados);

        if (buffer?.length) {
          const extensao =
            dados.tipo === 'webp' ? 'webp' :
            dados.tipo === 'video' ? 'mp4' :
            dados.tipo === 'audio' ? 'ogg' :
            dados.tipo === 'gif' ? 'gif' :
            'jpg';

          const nome = `media.${extensao}`;

          await fs.writeFile(path.join(pasta, nome), buffer);
          arquivos.push(`${nome} (${buffer.length})`);

          const audio = dados.objeto?.audioMessage;

          if (audio) {
            try {
              const fluxoAudio = await downloadContentFromMessage(audio, 'audio');
              const partesAudio = [];

              for await (const parte of fluxoAudio) partesAudio.push(parte);

              const audioBuffer = Buffer.concat(partesAudio);

              await fs.writeFile(path.join(pasta, 'audio.ogg'), audioBuffer);
              arquivos.push(`audio.ogg (${audioBuffer.length})`);
            } catch (e) {
              arquivos.push(`audio: falhou (${e.message})`);
            }
          }
        } else {
          arquivos.push('media: download falhou');
        }
      } else {
        arquivos.push('conteúdo não reconhecido');
      }
    }

    await reagir(ctx, '✅');

    return responder(
      ctx,
      `📁 *Arquivos salvos*\n${pasta}\n\n${arquivos.join('\n')}`
    );
  } catch (e) {
    console.error('[STICKER save]', e);
    await reagir(ctx, '❌');
    return responder(ctx, `Erro ao salvar os arquivos: ${e.message}`);
  }
};

export async function executarSticker(ctx, prefixo = '¥') {
  const sock = ctx.sock;
  const from = ctx.chat.id;
  const info = ctx.raw;
  const sender = dadosDoUsuario(ctx);
  const texto = String(ctx.input ?? '').trim();

  if (/^(help|ajuda|\?)$/i.test(texto)) {
    return responder(ctx, textoAjuda(prefixo));
  }

  if (/^(save|salvar|dump)\b/i.test(texto)) {
    return executarSave(ctx, prefixo);
  }

  if (/^(renamepack|renomearpack)\b/i.test(texto)) {
    return executarRenamePack(ctx, prefixo, texto);
  }

  if (/^(rename|renomear)\b/i.test(texto)) {
    return executarRename(ctx, prefixo, texto);
  }

  const tokens = texto.split(/\s+/).filter(Boolean);
  const comandoVideo = ['video', 'vid'].includes(normalizar(tokens[0] || ''));
  const textoModos = comandoVideo ? tokens.slice(1).join(' ') : texto;

  const { enquadre, acelerar } = parseModos(textoModos);

  const { visual, citada, dadosCitada } = montarVisual(ctx);

  if (!visual) {
    return responder(
      ctx,
      'Envie ou marque uma imagem, vídeo, GIF ou sticker.\n' +
      `Use *${prefixo}s help* para ver os modos.`
    );
  }

  const ehVideo =
    visual.dados.tipo === 'video' ||
    (visual.dados.tipo === 'gif' && visual.dados.tipoDownload === 'video');

  if (comandoVideo && !ehVideo) {
    return responder(
      ctx,
      `Marque um vídeo para usar *${prefixo}s video*.`
    );
  }

  await reagir(ctx, '⏳');

  try {
    const { audio, origem } = await resolverAudio(
      ctx,
      sock,
      from,
      sender,
      citada,
      dadosCitada
    );

    const convertido = await prepararVisual(
      sock,
      from,
      visual.no,
      visual.dados,
      { enquadre, acelerar }
    );

    let audioFinal = audio;
    let audioDoVideo = false;
    let semAudio = false;

    // s video: sempre usa o áudio do próprio vídeo
    if (!audioFinal && comandoVideo && ehVideo && convertido.original) {
      const volume = await medirVolume(
        convertido.original,
        visual.dados.tipo === 'gif' ? 'gif' : 'mp4'
      );

      if (volume !== -Infinity) {
        audioFinal = {
          buffer: convertido.original,
          mimetype: visual.dados.mime || 'video/mp4',
          segundos: visual.dados.segundos
        };
        audioDoVideo = true;
      } else {
        semAudio = true;
      }
    } else if (!audioFinal && !texto && ehVideo && convertido.original) {
      // s sem argumentos: detecta som e extrai automaticamente
      const volume = await medirVolume(
        convertido.original,
        visual.dados.tipo === 'gif' ? 'gif' : 'mp4'
      );

      if (volume > LIMIAR_AUDIO_DB) {
        audioFinal = {
          buffer: convertido.original,
          mimetype: visual.dados.mime || 'video/mp4',
          segundos: visual.dados.segundos
        };
        audioDoVideo = true;
      }
    }

    // áudio do vídeo acompanha o corte/aceleração da figurinha
    const opcoesAudio = audioDoVideo
      ? {
        duracaoMaxima: DURACAO_VIDEO_MAX,
        acelerarFator: convertido.acelerarFator || 1
      }
      : {};

    const mensagemAudio = audioFinal
      ? await criarMensagemAudio(
        sock,
        audioFinal.buffer,
        extensaoDoAudio(audioFinal.mimetype),
        audioFinal.segundos,
        from,
        opcoesAudio
      )
      : null;

    await enviarSticker(sock, from, info, convertido, mensagemAudio);

    if (origem === 'slot') clearSlot(sender);

    await reagir(ctx, '✅');

    if (semAudio) {
      await responder(
        ctx,
        'O vídeo não tem faixa de áudio — enviei a figurinha sem áudio.'
      );
    }
  } catch (e) {
    console.error('[STICKER s]', e);
    await reagir(ctx, '❌');
    await responder(ctx, 'Erro ao criar a figurinha.');
  }
}

export async function executarSelecao(ctx, prefixo = '¥', acaoForcada = null) {
  const sock = ctx.sock;
  const from = ctx.chat.id;
  const info = ctx.raw;
  const sender = dadosDoUsuario(ctx);
  const texto = String(ctx.input ?? '').trim();
  const tokens = texto.split(/\s+/).filter(Boolean);

  const acao = acaoForcada || normalizar(tokens[0] || '');
  const resto = acaoForcada ? tokens : tokens.slice(1);

  const pediuAjuda =
    ['help', 'ajuda', '?'].includes(acao) ||
    ['help', 'ajuda', '?'].includes(normalizar(resto[0] || ''));

  if (!acao || pediuAjuda) {
    return responder(ctx, textoAjuda(prefixo));
  }

  if (acao === '1') {
    if (normalizar(resto[0] || '') === 'null') {
      setSlot(sender, null);

      return responder(
        ctx,
        `✅ Slot 1: *sem áudio*.\n` +
        `Agora marque a mídia com *${prefixo}ss 2*.`
      );
    }

    const citada = mensagemCitada(info);
    const dados = citada ? detectarMidia(citada) : { ...MIDIA_VAZIA };

    if (!citada || dados.tipo !== 'audio') {
      return responder(
        ctx,
        `Marque um áudio com *${prefixo}ss 1*.\n` +
        `Para build sem áudio: *${prefixo}ss 1 null*.`
      );
    }

    const buffer = await baixarMidia(sock, from, citada, dados);

    if (!buffer?.length) {
      return responder(ctx, 'Não consegui baixar o áudio.');
    }

    setSlot(sender, {
      buffer,
      mimetype: dados.mime,
      segundos: dados.segundos
    });

    return responder(
      ctx,
      `🎵 Áudio selecionado!\n` +
      `Agora marque a mídia com *${prefixo}ss 2*.`
    );
  }

  if (acao === '2') {
    const { enquadre, acelerar } = parseModos(resto.join(' '));

    const { visual } = montarVisual(ctx);

    if (!visual) {
      return responder(
        ctx,
        `Marque ou envie a mídia com *${prefixo}ss 2* ` +
        `(sticker, imagem, vídeo ou GIF).`
      );
    }

    setSlotMedia(sender, {
      no: visual.no,
      dados: visual.dados,
      enquadre,
      acelerar
    });

    return responder(
      ctx,
      `🖼️ Mídia selecionada!\n` +
      `Agora mande *${prefixo}ss build* para montar.`
    );
  }

  if (['build', 'buildjson', 'montar', 'gerar'].includes(acao)) {
    const slot = getSlot(sender);

    if (!slot?.media) {
      return responder(
        ctx,
        `Selecione a mídia primeiro com *${prefixo}ss 2*.\n` +
        `Áudio: *${prefixo}ss 1* (ou *${prefixo}ss 1 null*).`
      );
    }

    const { enquadre, acelerar } = parseModos(resto.join(' '), {
      enquadre: slot.media.enquadre,
      acelerar: slot.media.acelerar
    });

    const audio = slot.audio ?? null;

    await reagir(ctx, '⏳');

    try {
      const convertido = await prepararVisual(
        sock,
        from,
        slot.media.no,
        slot.media.dados,
        { enquadre, acelerar }
      );

      const mensagemAudio = audio
        ? await criarMensagemAudio(
          sock,
          audio.buffer,
          extensaoDoAudio(audio.mimetype),
          audio.segundos,
          from
        )
        : null;

      if (acao === 'buildjson') {
        const preparado = await prepareWAMessageMedia(
          {
            sticker: convertido.buffer,
            isAnimated: Boolean(convertido.animado)
          },
          {
            upload: sock.waUploadToServer,
            jid: from
          }
        );

        preparado.stickerMessage.isAnimated = Boolean(convertido.animado);

        const mensagemJson = {
          ...preparado,
          ...(mensagemAudio
            ? {
                audioStickerMessage: {
                  message: {
                    ...preparado,
                    stickerMessage: {
                      ...preparado.stickerMessage,
                      audioMessage: mensagemAudio
                    }
                  }
                }
              }
            : {})
        };

        const json = JSON.stringify(
          mensagemJson,
          (_chave, valor) => {
            if (Buffer.isBuffer(valor)) return valor.toString('base64');

            if (valor instanceof Uint8Array) {
              return Buffer.from(valor).toString('base64');
            }

            return valor;
          },
          2
        );

        await responder(ctx, json);
      } else {
        await enviarSticker(sock, from, info, convertido, mensagemAudio);
      }

      clearSlot(sender);

      await reagir(ctx, '✅');
    } catch (e) {
      console.error('[STICKER ss]', e);
      await reagir(ctx, '❌');
      await responder(ctx, 'Erro ao montar a figurinha.');
    }

    return;
  }

  return responder(ctx, textoAjuda(prefixo));
}

// ==========================================
// REGISTRO DOS COMANDOS
// ==========================================

const prefixoConfig = () => String(config.prefix?.[0] ?? '¥');

const nomeDoComando = (command) => {
  const cmd = String(command || '').toLowerCase();
  const prefixos = Array.isArray(config.prefix)
    ? config.prefix
    : [config.prefix];

  for (const prefixo of prefixos) {
    const p = String(prefixo || '').toLowerCase();

    if (p && cmd.startsWith(p)) {
      return cmd.slice(p.length);
    }
  }

  return cmd;
};

// ss1/s1 -> 1 | ss2/s2 -> 2 | sbuild -> build | sbuildjson -> buildjson
const acaoDoAlias = (command) => {
  const nome = nomeDoComando(command);

  if (nome === 'ss1' || nome === 's1') return '1';
  if (nome === 'ss2' || nome === 's2') return '2';
  if (nome === 'sbuild') return 'build';
  if (nome === 'sbuildjson') return 'buildjson';

  return null;
};

const comandoSticker = {
  name: ['sticker', 's', 'fig', 'figurinha', 'stk', 'figs'],
  prefix: config.prefix,
  description: 'Cria figurinha de imagem, vídeo, GIF ou sticker, com ou sem áudio.',
  category: 'utils',

  callback: async ({ ctx, act }) => {
    try {
      await executarSticker(ctx, prefixoConfig());
    } catch (e) {
      console.error('[STICKER s]', e);

      try {
        await ctx.actions.text('Erro :/').send();
      } catch {}
    }

    return act.next();
  }
};

const comandoSelecao = {
  name: [
    'ss', 'figsel', 'figselect', 'fsel', 'stk2', 'selecionar',
    'ss1', 'ss2', 's1', 's2', 'sbuild', 'sbuildjson'
  ],
  prefix: config.prefix,
  description: 'Seleciona áudio e mídia em slots por usuário e monta a figurinha.',
  category: 'utils',

  callback: async ({ ctx, act }) => {
    try {
      await executarSelecao(ctx, prefixoConfig(), acaoDoAlias(ctx.command));
    } catch (e) {
      console.error('[STICKER ss]', e);

      try {
        await ctx.actions.text('Erro :/').send();
      } catch {}
    }

    return act.next();
  }
};

export { acaoDoAlias, prefixoConfig, comandoSticker, comandoSelecao };

export default [comandoSticker, comandoSelecao];
