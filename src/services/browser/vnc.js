// src/services/browser/vnc.js
// Servidor VNC temporário (x11vnc) com senha, firewall e expiração automática.

import puppeteer from "puppeteer";

import {
  spawn,
  execFile
} from "node:child_process";

import { promisify } from "node:util";
import { randomBytes, randomInt } from "node:crypto";
import net from "node:net";

import {
  mkdtemp,
  chmod,
  rm,
  mkdir,
  writeFile,
  readFile,
  unlink
} from "node:fs/promises";

import { join } from "node:path";
import { tmpdir } from "node:os";

import { dataPath } from "../../core/paths.js";

const execFileAsync = promisify(execFile);

// ==========================================
// ESTADO
// ==========================================

let vncProcess = null;
let vncPassword = null;
let vncPort = null;
let vncIP = null;
let vncPasswordDir = null;
let vncTimer = null;
let vncStarting = false;
let vncStopping = false;



// ==========================================
// CONFIGURAÇÕES
// ==========================================

const VNC_TIMEOUT = 30 * 60 * 1000;

const VNC_STATE_DIR =
  process.env.VNC_STATE_DIR ?? dataPath("tmp", "vnc");
const VNC_STATE_FILE = join(VNC_STATE_DIR, "state.json");

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

// ==========================================
// IP PÚBLICO
// ==========================================

async function getPublicIP() {
  const response = await fetch("https://api.ipify.org", {
    signal: AbortSignal.timeout(5000)
  });

  if (!response.ok) {
    throw new Error("Não foi possível obter o IP público.");
  }

  return (await response.text()).trim();
}

// ==========================================
// PORTA ALEATÓRIA
// ==========================================

async function findFreePort() {
  for (let attempt = 0; attempt < 100; attempt++) {
    const port = randomInt(10001, 65536);

    const available = await new Promise(resolve => {
      const server = net.createServer();

      server.once("error", () => resolve(false));

      server.listen(port, "0.0.0.0", () => {
        server.close(error => resolve(!error));
      });
    });

    if (available) return port;
  }

  throw new Error("Não foi possível encontrar uma porta livre.");
}

// ==========================================
// UFW
// ==========================================

// o bot roda como usuário comum; ufw precisa de root
const runPrivileged = (command, args, options) => {
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

  return isRoot
    ? execFileAsync(command, args, options)
    : execFileAsync("sudo", ["-n", command, ...args], options);
};

async function openFirewallPort(port) {
  await runPrivileged("ufw", [
    "allow",
    `${port}/tcp`
  ], { timeout: 15000 });
}

async function closeFirewallPort(port) {
  const { stdout } = await runPrivileged("ufw", [
    "status"
  ], { timeout: 15000 });

  const exists = stdout.split("\n").some(line => {
    const value = line.trim();

    return value === `${port}/tcp` ||
      value === `${port}/tcp (v6)`;
  });

  if (!exists) return;

  await runPrivileged("ufw", [
    "--force",
    "delete",
    "allow",
    `${port}/tcp`
  ], { timeout: 15000 });
}

// ==========================================
// PERSISTÊNCIA
// ==========================================

async function saveVNCState(port) {
  await mkdir(VNC_STATE_DIR, {
    recursive: true,
    mode: 0o700
  });

  await chmod(VNC_STATE_DIR, 0o700);

  const now = Date.now();

  const state = {
    port,
    createdAt: now,
    expiresAt: now + VNC_TIMEOUT
  };

  await writeFile(
    VNC_STATE_FILE,
    JSON.stringify(state, null, 2),
    { mode: 0o600 }
  );

  await chmod(VNC_STATE_FILE, 0o600);
}

async function removeVNCState() {
  await unlink(VNC_STATE_FILE).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
}

async function recoverPreviousVNC() {
  let state;

  try {
    state = JSON.parse(
      await readFile(VNC_STATE_FILE, "utf8")
    );
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  if (
    !Number.isInteger(state.port) ||
    state.port < 10001 ||
    state.port > 65535
  ) {
    throw new Error("Registro VNC anterior inválido.");
  }

  console.log(`[VNC] Removendo regra antiga: ${state.port}`);

  await closeFirewallPort(state.port);
  await removeVNCState();

  console.log("[VNC] Recuperação concluída.");
}

const recoveryPromise = recoverPreviousVNC().catch(error => {
  console.warn(`[VNC] recuperação ignorada: ${error.message}`);
});

// ==========================================
// SENHA VNC
// ==========================================

async function storeVNCPassword(password, file) {
  return new Promise((resolve, reject) => {
    const child = spawn("x11vnc", [
      "-storepasswd",
      password,
      file
    ], {
      stdio: "ignore"
    });

    child.once("error", reject);

    child.once("close", code => {
      if (code !== 0) {
        reject(new Error("Falha ao criar senha VNC."));
        return;
      }

      resolve();
    });
  });
}

// ==========================================
// AGUARDAR VNC
// ==========================================

async function waitForVNC(port, child) {
  for (let i = 0; i < 30; i++) {
    if (
      child.exitCode !== null ||
      child.signalCode !== null
    ) {
      throw new Error("O processo VNC encerrou inesperadamente.");
    }

    const connected = await new Promise(resolve => {
      const socket = net.createConnection({
        host: "127.0.0.1",
        port
      });

      socket.setTimeout(500);

      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });

      socket.once("error", () => {
        socket.destroy();
        resolve(false);
      });

      socket.once("timeout", () => {
        socket.destroy();
        resolve(false);
      });
    });

    if (connected) return;

    await sleep(200);
  }

  throw new Error("Tempo esgotado ao iniciar VNC.");
}

// ==========================================
// ENCERRAMENTO
// ==========================================

async function stopVNC() {
  if (vncStopping) return;

  vncStopping = true;

  try {
    if (vncTimer) {
      clearTimeout(vncTimer);
      vncTimer = null;
    }

    const processToClose = vncProcess;
    const portToClose = vncPort;
    const directoryToRemove = vncPasswordDir;

    vncProcess = null;
    vncPassword = null;
    vncPort = null;
    vncIP = null;
    vncPasswordDir = null;

    if (
      processToClose &&
      processToClose.exitCode === null &&
      processToClose.signalCode === null
    ) {
      processToClose.kill("SIGTERM");
    }

    const errors = [];

    if (portToClose !== null) {
      await closeFirewallPort(portToClose).catch((erro) =>
        console.warn(`[VNC] não removi a regra de firewall: ${erro.message.split("\n")[0]}`)
      );
    }

    if (directoryToRemove) {
      await rm(directoryToRemove, {
        recursive: true,
        force: true
      }).catch(error => errors.push(error));
    }

    if (errors.length === 0) {
      await removeVNCState().catch(error => errors.push(error));
    }

    if (errors.length) {
      throw new Error(
        errors.map(error => error.message).join("; ")
      );
    }
  } finally {
    vncStopping = false;
  }
}

// ==========================================
// API
// ==========================================

/** Inicia o VNC e devolve { ip, port, password }. */
export async function startVNC(displayInformado) {
  if (vncStarting || vncStopping) throw new Error("VNC ocupado. Aguarde.");
  if (vncProcess) throw new Error("VNC já está ativo.");

  vncStarting = true;

  try {
    await recoveryPromise;

    const display = displayInformado ?? process.env.DISPLAY;

    if (!display) throw new Error("Sem tela: rode nav start antes do VNC.");

    vncPort = await findFreePort();
    vncPassword = randomBytes(4).toString("hex").toUpperCase();
    vncPasswordDir = await mkdtemp(join(tmpdir(), "valley-vnc-"));

    await chmod(vncPasswordDir, 0o700);

    const passwordFile = join(vncPasswordDir, "password");

    await storeVNCPassword(vncPassword, passwordFile);
    await chmod(passwordFile, 0o600);

    vncProcess = spawn("x11vnc", [
      "-display", display,
      "-rfbport", String(vncPort),
      "-rfbauth", passwordFile,
      "-forever",
      "-shared",
      "-listen", "0.0.0.0",
      "-noxdamage"
    ], { stdio: "ignore" });

    const currentProcess = vncProcess;

    currentProcess.once("exit", () => {
      if (vncProcess === currentProcess) {
        stopVNC().catch((error) => console.error("[VNC] limpeza:", error));
      }
    });

    await waitForVNC(vncPort, currentProcess);

    await saveVNCState(vncPort);
    await openFirewallPort(vncPort).catch((erro) =>
      console.warn(`[VNC] firewall não liberado (${erro.message.split("\n")[0]}); siga com túnel SSH.`)
    );

    const ip = await getPublicIP();
    const result = { ip, port: vncPort, password: vncPassword };

    vncIP = ip;

    vncTimer = setTimeout(() => {
      stopVNC().catch((error) => console.error("[VNC] expiração:", error));
    }, VNC_TIMEOUT);

    return result;
  } catch (error) {
    await stopVNC().catch(() => {});
    throw error;
  } finally {
    vncStarting = false;
  }
}

export function vncStatus() {
  return {
    active: Boolean(vncProcess),
    ip: vncIP,
    port: vncPort,
    password: vncPassword,
    busy: vncStarting || vncStopping
  };
}

export { stopVNC };
export default { startVNC, stopVNC, vncStatus };
