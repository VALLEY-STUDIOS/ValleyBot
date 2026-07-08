// more/core/connection.js

import * as baileys from 'baileys-mod';
import * as baileysV2 from 'baileys-mod';
import fs from 'fs';
import fsp from 'fs/promises';
import pino from "pino";

const correctedButtons = (message) => {
  const requires = !!(message.buttonsMessage || message.templateMessage || message.listMessage);
  return requires ? {
    viewOnceMessage: {
      message: {
        messageContextInfo: {
          deviceListMetadataVersion: 2,
          deviceListMetadata: {}
        },
        ...message,
      }
    }
  }: message;
}

const newConnection = async (sock, options = {}, createConnection = true) => {
  const more = {
    sock,
    sockOptions: {
      ...sock
    }.options,
    connectionOptions: options
  }

  const {
    botNumber: PhoneNumber,
    askNumber,
    validateNumber,
    customCode,
    formatCode,
    onCode,
    onInvalidNumber,
    onFirstLogin,
    onConnectionUpdate,
    onConnected,
    toReconnect,
    onClose
  } = options;

  let paired = false;
  const createCon = async (update = {}, verify = true) => {
    const {
      qr
    } = update
    if ((qr && !sock.authState.creds.registered && !paired) || !verify) {
      await onFirstLogin?.({
        ...more, "type": "inProgress", "status": true
      });
      let number = PhoneNumber;

      if (!number && askNumber) {
        number = await askNumber?.({
          ...more, "type": "inProgress", "status": true
        }) ?? "";
      }

      if (validateNumber && !await validateNumber(number, {
        ...more, "type": "inProgress", "status": true
      })) {
        if (onInvalidNumber) {
          await onInvalidNumber?.(number, {
            ...more, "type": "Error", "status": false
          })
        } else {
          throw new Error("Número inválido");
        }
      }

      const cleanNumber = String(number || "").replace(/[^0-9]/g, '');

      let code = await sock.requestPairingCode(cleanNumber, customCode);
      paired = true;
      if (formatCode) {
        code = formatCode?.(code, {
          ...more, "type": "inProgress", "status": true
        });
      }

      onCode?.(code, {
        ...more, "type": "inProgress", "status": true
      });
    }
  }

  let listener
  const stop = (lvl = 0) => {
    if (lvl === 1) {
      sock.ws?.close?.()
      sock.ev?.removeAllListeners?.();
    } else {
      if (listener) {
        sock.ev.off('connection.update', listener);
      }
    }
    sock.end();
  };

  listener = async (update) => {
    if (createConnection) {
      await createCon(update)
    }
    onConnectionUpdate?.(update, {
      ...more, "type": "connectionUpdated", "status": true
    });

    if (update.connection === 'open') {
      onConnected?.(update, {
        ...more, "type": "connected", "status": true
      });
    }

    if (update.connection === 'close') {
      const statusCode = update.lastDisconnect?.error?.output?.statusCode
      onClose?.(update, stop, {
        ...more, "type": "disconnected", "status": true
      });
      if (statusCode !== baileys.DisconnectReason.loggedOut) {
        if (toReconnect) toReconnect(update, stop, {
          ...more, "type": "disconnected", "status": true
        })
      }

    }
  };
  sock.ev.on('connection.update', listener);

  return {
    stop,
    manualConnect: createCon
  };
};

const MakeSocket = async (options = {}) => {
  let {
    version,
    isLatest = false
  } = options.versionInfo ?? {}
  if (!version) {
    ({
      version, isLatest
    } = await baileysV2.fetchLatestBaileysVersion())
  }

  let {
    state,
    saveCreds
  } = options.AuthFiles ?? {}
  if (!state && !saveCreds) {
    ({
      state, saveCreds
    } = await baileys.useMultiFileAuthState(options.AuthFiles?.path ?? './more/connection'))
  }

  const sock1 = baileys.makeWASocket({
    version,
    auth: state,
    printQRInTerminal: !!options.printQr,
    browser: options.BrowserArray ?? baileysV2.Browsers.ubuntu('Chrome'),
    logger: pino( {
      level: options.pinoLevel ?? 'silent'
    }),
    mobile: !!options.isMobile,
    ...(options.extra ?? {})
  })

  sock1.ev.on('creds.update', saveCreds)

  const sock = {
    ...sock1,
    onEvent: sock1.ev.on,
    options
  }
  sock.createConnection = (options) => {
    return newConnection(sock, options, true)
  }

  return {
    sock,
    extras: {
      state,
      saveCreds,
      version,
      isLatest
    }
  }
}

export {
  MakeSocket,
  newConnection
}

export default MakeSocket;