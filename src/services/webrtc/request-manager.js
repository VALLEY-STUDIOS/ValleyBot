import { EventEmitter } from "node:events";
import { decodeMessage, encodeMessage, makeId, DEFAULT_TIMEOUT_MS, MAX_BODY_BYTES } from "./protocol.js";
import { HttpGateway } from "./http-gateway.js";

export class RequestManager extends EventEmitter {
    constructor(options = {}) {
        super();
        this.gateway = options.gateway ?? new HttpGateway(options);
        this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        this.pending = new Map();
    }

    async handle(sessionId, raw, send) {
        let message;
        try { message = decodeMessage(raw); } catch (error) { this.emit("error", { sessionId, error }); return false; }
        if (message.type === "http.cancel") return this.cancel(sessionId, message.id);
        if (message.type !== "http.request") return false;
        if (typeof message.id !== "string" || typeof message.url !== "string") {
            this.sendError(sessionId, message.id, send, "PROTOCOL_ERROR", "Requisição incompleta.");
            return false;
        }
        if (this.pending.has(`${sessionId}:${message.id}`)) {
            this.sendError(sessionId, message.id, send, "DUPLICATE_ID", "ID de requisição duplicado.");
            return false;
        }
        const key = `${sessionId}:${message.id}`;
        const controller = new AbortController();
        this.pending.set(key, { controller });
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
            const result = await this.gateway.request({ ...message, signal: controller.signal });
            if (Buffer.byteLength(result.bodyBase64, "utf8") > MAX_BODY_BYTES * 2) throw Object.assign(new Error("Resposta maior que o limite."), { code: "PAYLOAD_TOO_LARGE" });
            send(encodeMessage({ type: "http.response", id: message.id, ...result }));
            this.emit("response", { sessionId, id: message.id, status: result.status });
        } catch (error) {
            const code = error.code ?? (error.name === "AbortError" ? "TIMEOUT" : "UPSTREAM_ERROR");
            this.sendError(sessionId, message.id, send, code, error.message || "Erro na requisição.");
        } finally { clearTimeout(timer); this.pending.delete(key); }
        return true;
    }

    sendError(sessionId, id, send, code, message) {
        try { send(encodeMessage({ type: "http.error", id: id ?? makeId("error"), error: { code, message } })); } catch (error) { this.emit("error", { sessionId, error }); }
    }

    cancel(sessionId, id) {
        const item = this.pending.get(`${sessionId}:${id}`);
        if (!item) return false;
        item.controller.abort();
        return true;
    }

    closeSession(sessionId) {
        for (const [key, item] of this.pending) if (key.startsWith(`${sessionId}:`)) { item.controller.abort(); this.pending.delete(key); }
    }
}
