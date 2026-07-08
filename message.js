// message.js

import * as baileys from 'baileys-mod';
import fs from "fs";
import path from "path";
import {
  pathToFileURL
} from "url";
import Database from '#db';
import { editMessage } from "./edit.js"


const dB = new Database("editall");
import {
  commandHandler,
  commandData
} from "./more/core/commandHandler.js";
import util from "util";

const Handler = new commandHandler()

async function loadCommands(dir, handler) {
  const loaded = []

  const walk = async (currentDir, depth) => {
    if (depth > 2) return

    const entries = fs.readdirSync(currentDir, {
      withFileTypes: true
    })

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name)

      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1)
        continue
      }

      if (!entry.name.endsWith(".js")) continue

      const mod = await import(pathToFileURL(fullPath))

      const imported = mod.default || mod

      const commands = Array.isArray(imported) ? imported: [imported]

      for (const cmd of commands) {
        if (!cmd || typeof cmd !== "object") {
          console.warn(`[CMD LOADER] ${entry.name} inválido (não é objeto)`)
          continue
        }

        const name = cmd.name

        const validName =
        (typeof name === "string" && name.trim() !== "") ||
        (Array.isArray(name) && name.length > 0)

        if (!validName) {
          console.warn(`[CMD LOADER] ${entry.name} inválido (sem name válido)`)
          continue
        }

        if (typeof cmd.callback !== "function") {
          console.warn(`[CMD LOADER] ${entry.name} inválido (sem callback)`)
          continue
        }

        const result = handler.add(cmd)

        if (result.status) {
          const nameLabel = Array.isArray(cmd.name)
          ? cmd.name.join(", "): cmd.name

          loaded.push(nameLabel)
        } else {
          console.warn(`[CMD LOADER] falha ao registrar ${cmd.name}`)
        }
      }
    }
  }
  
  await walk(dir, 1);
  
  return loaded
}

async function loadPlugins(dir, handler) {
  const loaded = []

  const walk = async (currentDir, depth) => {
    if (depth > 2) return

    const entries = fs.readdirSync(currentDir, {
      withFileTypes: true
    })

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name)

      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1)
        continue
      }

      if (!entry.name.endsWith(".js")) continue

      const mod = await import(pathToFileURL(fullPath))

      const imported = mod.default || mod

      const plugins = Array.isArray(imported)
        ? imported
        : [imported]

      for (const plugin of plugins) {

        if (!plugin || typeof plugin !== "object") {
          console.warn(`[PLUGIN LOADER] ${entry.name} inválido (não é objeto)`)
          continue
        }

        const {
          name,
          callback,
          index
        } = plugin

        if (
          typeof name !== "string" ||
          !name.trim()
        ) {
          console.warn(`[PLUGIN LOADER] ${entry.name} inválido (sem name válido)`)
          continue
        }

        if (typeof callback !== "function") {
          console.warn(`[PLUGIN LOADER] ${entry.name} inválido (sem callback)`)
          continue
        }

        if (typeof index !== "number") {
          console.warn(`[PLUGIN LOADER] ${entry.name} inválido (sem index numérico)`)
          continue
        }
        
        console.log(name)

        const result = handler.use({
          fn: callback,
          index
        })

        loaded.push({
          name,
          stop: result.stop
        })
      }
    }
  }

  await walk(dir, 1)

  return loaded
}

await loadCommands("./B_Commands/", Handler)
await loadPlugins("./C_Plugins/", Handler)
async function messageHandler(msg) {
  if (!msg?.context?.from || msg?.context?.from === "120363142999607164@g.us") return
  await msg.context.sock.readMessages([msg.messages.raw.key])

  await Handler.run(msg)
  const ctx = msg
  const enabled = dB.getWithFallset(
    ctx?.context?.from,
    false
  );
 if (enabled && !ctx?.context?.user?.isDono) {
    const datas = dB.getWithFallset(
      "MSGS",
      [ "A Valley Domina", "A valley está no controle" ]
    )
    const valor = datas[Math.floor(Math.random() * datas.length)];
    await editMessage({ jid: msg?.context?.from, replyId: msg?.messages?.raw?.key?.id, sock: msg.context.sock }, valor, async (data) => {
       await data.sock.sendMessage(data.jid, {
         delete: { id: data.replyId }
       });
    });
  }
}

export {
  messageHandler
}
export default messageHandler