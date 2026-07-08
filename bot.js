// bot.js

import fs from "fs";

if (!fs.existsSync("./more/tmp")) {
  fs.mkdirSync("./more/tmp");
}

process.env.TMPDIR = "./more/tmp";

import * as baileys from 'baileys-mod';
import messageHandler from './message.js';
import MakeSocket from './more/core/connection.js';
import messageParser from './more/core/messageParser.js';
import CreateContext from './more/core/actionContext.js';
import getInfos from './more/core/messageContext.js'

import pino from 'pino';
import readline from 'readline';

const rl = readline.createInterface({
  input: process.stdin, output: process.stdout
})
console.question = (text) => new Promise((resolve) => rl.question(text, resolve))

const {
  sock: socket
} = await MakeSocket();

await socket.createConnection({
  askNumber: async () => {
    return await console.question('😃 Por Favor Me diga Seu número: \n');
  },
  validateNumber: async (number) => {
    return number.length >= 10;
  },
  onCode: (code) => {
    console.log('✅ Código recebido com sucesso: ' + code);
  },
  formatCode: (code) => {
    return code.match(/.{1,4}/g)?.join('-');
  },
  onInvalidNumber: (number) => {
    console.log('❌ Número inválido: ' + number);
  },
  onFirstLogin: () => {
	  console.log('✅ Primeiro login...');
  },
  onConnected: (update, more) => {
    console.log('✅ Conectado com sucesso.');


    const sock = more.sock
/*
    sock.ev.on("group-participants.update", async (data) => {
  console.log(data);
});

*/
    sock.onEvent('messaging.history-set', async (m) => {
       console.log(m)
    });
  
    sock.onEvent('messages.upsert', async ({
      messages
    }) => {
      try {
        const info = messages[0]
        const from = info.key.remoteJid

        const finalizedContext = await getInfos({
          "parsedMessage": messageParser(info),
          "actions": CreateContext( {
            sock, from, info
          }),
          "realMessage": info,
          "realMessages": messages,
          from,
          sock
        });

        await messageHandler(finalizedContext);
      } catch (e) {
        console.log(e)
      }
    })
  },

  onClose: (update, stop) => {
    console.log('❌ Conexão fechada:' + update.lastDisconnect?.error?.output?.statusCode);
  },
  toReconnect: async (update, stop, more) => {
    console.log(more.sock.options)
    console.log('🔄 Reconectando sem refazer pairing...')
    const {
      sock: sock2
    } = await MakeSocket(more.sock.options);
    await sock2.createConnection(more.connectionOptions)
  }
});

