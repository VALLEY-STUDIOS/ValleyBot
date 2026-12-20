// src/core/connection.js
// Criação do socket Baileys e gerenciamento de conexão/reconexão.

import * as baileys from "valley-baileys";
import pino from "pino";

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function createSocket({
  authPath = "./src/data/session",
  pinoLevel = "silent",
  printQr = false,
  browser,
  mobile = false,
  extra = {},
  version
} = {}) {
  const versionInfo = version ?? (await baileys.fetchLatestBaileysVersion());
  const { state, saveCreds } = await baileys.useMultiFileAuthState(authPath);

  const sock = baileys.makeWASocket({
    version: versionInfo.version,
    auth: state,
    printQRInTerminal: printQr,
    browser: browser ?? baileys.Browsers.ubuntu("Chrome"),
    logger: pino({ level: pinoLevel }),
    markOnlineOnConnect: false,
    mobile,
    ...extra
  });

  sock.ev.on("creds.update", saveCreds);
  sock.onEvent = sock.ev.on.bind(sock.ev);

  return { sock, state, saveCreds, version: versionInfo };
}

export class ConnectionManager {
  constructor({
    authPath = "./src/data/session",
    pinoLevel = "silent",
    logger,
    events,
    config,
    askNumber,
    onPairingCode,
    browser,
    mobile = false,
    extra = {}
  } = {}) {
    this.authPath = authPath;
    this.pinoLevel = pinoLevel;
    this.logger = logger;
    this.events = events;
    this.config = config;
    this.askNumber = askNumber;
    this.onPairingCode = onPairingCode;
    this.browser = browser;
    this.mobile = mobile;
    this.extra = extra;

    this.sock = null;
    this.state = null;
    this.isOpen = false;
    this.attempts = 0;
    this.pairingRequested = false;
    this.stopped = false;
    this.listener = null;
  }

  async connect() {
    this.stopped = false;

    const { sock, state } = await createSocket({
      authPath: this.authPath,
      pinoLevel: this.pinoLevel,
      browser: this.browser,
      mobile: this.mobile,
      extra: this.extra
    });

    this.sock = sock;
    this.state = state;

    this.listener = (update) => this.#handleUpdate(update).catch((error) =>
      this.logger?.error("[connection] falha no handler de update:", error)
    );

    sock.ev.on("connection.update", this.listener);

    return sock;
  }

  async #handleUpdate(update) {
    const { connection, qr, lastDisconnect } = update;

    this.logger?.debug(`[connection] update: ${connection ?? "qr"}`);

    if (qr && !this.state?.creds?.registered && !this.pairingRequested) {
      this.pairingRequested = true;
      await this.#requestPairing();
    }

    if (connection === "open") {
      this.isOpen = true;
      this.attempts = 0;
      this.logger?.info("[connection] conectado");
      await this.events?.emit("connection:open", { sock: this.sock });
      return;
    }

    if (connection === "close") {
      this.isOpen = false;
      const statusCode = lastDisconnect?.error?.output?.statusCode;

      this.logger?.warn(`[connection] fechada (status ${statusCode ?? "?"})`);
      await this.events?.emit("connection:close", { statusCode, sock: this.sock });

      if (this.stopped) return;
      if (statusCode === baileys.DisconnectReason.loggedOut) {
        this.logger?.error(
          "[connection] sessão encerrada (loggedOut). Remova data/session e pareie novamente."
        );
        return;
      }

      await this.reconnect();
    }
  }

  async #requestPairing() {
    try {
      let number = this.config?.pairingNumber;

      if (!number && this.askNumber) number = await this.askNumber();

      const clean = String(number ?? "").replace(/\D+/g, "");

      if (clean.length < 10) {
        this.logger?.warn("[connection] número inválido para pareamento");
        return;
      }

      const code = await this.sock.requestPairingCode(clean);
      const formatted = code?.match(/.{1,4}/g)?.join("-") ?? code;

      this.logger?.info(`[connection] código de pareamento: ${formatted}`);
      this.onPairingCode?.(formatted);
      await this.events?.emit("connection:pairing", { code: formatted });
    } catch (error) {
      this.pairingRequested = false;
      this.logger?.error("[connection] falha ao pedir código:", error);
    }
  }

  async reconnect() {
    const base = this.config?.connection?.reconnectDelayMs ?? 3000;
    const max = this.config?.connection?.maxReconnectDelayMs ?? 60000;

    this.attempts += 1;
    const delay = Math.min(base * 2 ** (this.attempts - 1), max);

    this.logger?.info(`[connection] reconectando em ${Math.round(delay / 1000)}s (tentativa ${this.attempts})`);

    await this.#disposeSocket();
    await wait(delay);

    if (this.stopped) return;

    try {
      await this.connect();
    } catch (error) {
      this.logger?.error("[connection] reconexão falhou:", error);
      await this.reconnect();
    }
  }

  async #disposeSocket() {
    if (!this.sock) return;

    try {
      if (this.listener) this.sock.ev.off("connection.update", this.listener);
      this.sock.ev.removeAllListeners?.();
      this.sock.end?.();
    } catch {
      // socket já encerrado
    }

    this.sock = null;
  }

  async stop() {
    this.stopped = true;
    await this.#disposeSocket();
    this.isOpen = false;
  }
}

export default ConnectionManager;
