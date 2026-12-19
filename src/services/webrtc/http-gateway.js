import dns from "node:dns/promises";
import net from "node:net";
import { DEFAULT_TIMEOUT_MS, MAX_BODY_BYTES } from "./protocol.js";

const PRIVATE_RANGES = [
    /^127\./, /^10\./, /^192\.168\./, /^169\.254\./,
    /^172\.(1[6-9]|2\d|3[0-1])\./, /^0\./, /^::1$/, /^fc/i, /^fd/i, /^fe80:/i
];

function isPrivateAddress(address) {
    if (net.isIPv4(address)) return PRIVATE_RANGES.some(re => re.test(address));
    if (net.isIPv6(address)) return PRIVATE_RANGES.some(re => re.test(address));
    return false;
}

async function assertPublicDestination(url) {
    const hostname = url.hostname.toLowerCase();
    if (["localhost", "localhost.localdomain"].includes(hostname) || hostname.endsWith(".local")) {
        throw Object.assign(new Error("Destino local não permitido."), { code: "URL_BLOCKED" });
    }
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records.length || records.some(record => isPrivateAddress(record.address))) {
        throw Object.assign(new Error("Destino privado ou não resolvido não permitido."), { code: "URL_BLOCKED" });
    }
}

function normalizeHeaders(headers = {}) {
    const result = {};
    for (const [name, value] of Object.entries(headers)) {
        if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name)) continue;
        if (["host", "content-length", "connection"].includes(name.toLowerCase())) continue;
        const stringValue = Array.isArray(value) ? value.join(", ") : String(value);
        if (stringValue.length > 8192) throw Object.assign(new Error("Cabeçalho muito grande."), { code: "INVALID_HEADERS" });
        result[name] = stringValue;
    }
    return result;
}

export class HttpGateway {
    constructor(options = {}) {
        this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
        this.maxBodyBytes = options.maxBodyBytes ?? MAX_BODY_BYTES;
        this.allowPrivateNetworks = options.allowPrivateNetworks === true;
    }

    async request(input = {}) {
        const method = String(input.method ?? "GET").toUpperCase();
        if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(method)) {
            throw Object.assign(new Error("Método HTTP não permitido."), { code: "METHOD_NOT_ALLOWED" });
        }
        let url;
        try { url = new URL(String(input.url)); } catch {
            throw Object.assign(new Error("URL inválida."), { code: "INVALID_URL" });
        }
        if (!["http:", "https:"].includes(url.protocol)) {
            throw Object.assign(new Error("Somente HTTP e HTTPS são permitidos."), { code: "INVALID_PROTOCOL" });
        }
        if (!this.allowPrivateNetworks) await assertPublicDestination(url);
        const headers = normalizeHeaders(input.headers);
        const body = input.bodyBase64 ? Buffer.from(input.bodyBase64, "base64") : null;
        if (body && body.length > this.maxBodyBytes) throw Object.assign(new Error("Corpo da requisição muito grande."), { code: "PAYLOAD_TOO_LARGE" });

        const controller = input.signal ? null : new AbortController();
        const signal = input.signal ?? controller.signal;
        const timer = controller ? setTimeout(() => controller.abort(), this.timeoutMs) : null;
        try {
            const response = await fetch(url, { method, headers, body: body?.length ? body : undefined, redirect: "manual", signal });
            const bytes = Buffer.from(await response.arrayBuffer());
            if (bytes.length > this.maxBodyBytes) throw Object.assign(new Error("Corpo da resposta muito grande."), { code: "PAYLOAD_TOO_LARGE" });
            const responseHeaders = {};
            for (const [name, value] of response.headers) responseHeaders[name] = value;
            return { status: response.status, statusText: response.statusText, headers: responseHeaders, bodyBase64: bytes.toString("base64") };
        } catch (error) {
            if (error.name === "AbortError") throw Object.assign(new Error("Timeout na requisição HTTP."), { code: "TIMEOUT" });
            if (error.code) throw error;
            throw Object.assign(new Error(error.message || "Falha HTTP/DNS/TLS."), { code: "UPSTREAM_ERROR" });
        } finally { if (timer) clearTimeout(timer); }
    }
}
