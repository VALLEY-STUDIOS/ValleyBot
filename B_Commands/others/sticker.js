import config from '../../config.json' with { type: 'json' }

import { spawn } from 'child_process'
import mimetype from 'mime-types'

const getExtension = async (type) => {
  return await mimetype.extension(type)
}

const getFilter = (mode) => {
  if (mode === 'forçar') {
    return 'scale=512:512'
  }

  if (mode === 'barras') {
    return 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black'
  }

  return 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512'
}

const ffmpegBuffer = (inputBuffer, mode = 'encaixar') => {
  return new Promise((resolve, reject) => {
    const filter = getFilter(mode)

    const ffmpeg = spawn('ffmpeg', [
      '-i', 'pipe:0',
      '-f', 'webp',
      '-vcodec', 'libwebp',
      '-filter:v', `fps=15,${filter}`,
      '-lossless', '1',
      '-loop', '0',
      '-preset', 'default',
      '-an',
      '-fps_mode', 'cfr',
      'pipe:1'
    ], {
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let output = Buffer.alloc(0)

    ffmpeg.stdout.on('data', (chunk) => {
      output = Buffer.concat([output, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)])
    })

    ffmpeg.on('close', () => resolve(output))
    ffmpeg.on('error', reject)

    ffmpeg.stdin.write(inputBuffer)
    ffmpeg.stdin.end()
  })
}

export async function sticker(ctx) {
  const client = ctx.context.sock
  const from = ctx.context.from
  const info = ctx.messages.raw

  const enviar = (text) => ctx.actions.text(text).send()

  const mode = (ctx.question || '')
    .trim()
    .split(/\s+/)[0]

  const finalMode =
    mode === 'forçar' ? 'forçar' :
    mode === 'barras' ? 'barras' :
    'encaixar'

  try {
    await enviar(`Aguarde... modo: ${finalMode}`)

    const quoted = ctx.messages?.parsed?.extendedMessage?.message

    const imageMsg = info.message?.imageMessage ? info.message : undefined
    const videoMsg = info.message?.videoMessage ? info.message : undefined
    const quotedImage = quoted?.imageMessage ? quoted : undefined
    const quotedVideo = quoted?.videoMessage ? quoted : undefined

    let media
    let buffer
    let result

    if (imageMsg || quotedImage) {
      media = quotedImage || imageMsg
      buffer = await ctx.downloadMedia(media)
      console.log(buffer)
      result = await ffmpegBuffer(buffer.buffer, finalMode)

      return client.sendMessage(from, { sticker: result }, { quoted: info })
    }

    if (videoMsg || quotedVideo) {
      media = quotedVideo || videoMsg

      if (media.videoMessage.seconds > 10) {
        return enviar("⚠️ O vídeo deve ter no máximo 10 segundos.")
      }

      buffer = await ctx.downloadMedia(media)
      result = await ffmpegBuffer(buffer.buffer, finalMode)

      return client.sendMessage(from, { sticker: result }, { quoted: info })
    }

    return enviar("⚠️ Envie ou marque uma imagem ou vídeo (máx. 10 segundos).")

  } catch (err) {
    console.error(err)
    return enviar("❌ Ocorreu um erro ao criar o sticker.")
  }
}

export default {
  name: ["sticker", "s"],
  prefix: config.prefix,
  description: "Cria um sticker.",
  category: "utils",

  callback: async ({ ctx, act }) => {
    const { next } = act
    await sticker(ctx)
    return next()
  }
}