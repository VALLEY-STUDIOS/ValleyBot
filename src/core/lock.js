// src/core/lock.js
// Lock de instância única. Evita o cenário atual em produção, com dois
// processos `node bot.js` disputando a mesma sessão do WhatsApp.

import fs from "node:fs";
import path from "node:path";

const isProcessAlive = (pid) => {
  if (!pid) return false;

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

export class InstanceLock {
  constructor(file) {
    this.file = file;
    this.acquired = false;
  }

  read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      return null;
    }
  }

  acquire() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });

    const current = this.read();

    if (current?.pid && current.pid !== process.pid && isProcessAlive(current.pid)) {
      return {
        acquired: false,
        reason: "running",
        pid: current.pid,
        startedAt: current.startedAt
      };
    }

    fs.writeFileSync(
      this.file,
      JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }, null, 2)
    );

    this.acquired = true;
    return { acquired: true, pid: process.pid };
  }

  release() {
    if (!this.acquired) return;

    const current = this.read();
    if (current?.pid === process.pid) {
      try {
        fs.rmSync(this.file, { force: true });
      } catch {
        // best-effort
      }
    }

    this.acquired = false;
  }
}

export default InstanceLock;
