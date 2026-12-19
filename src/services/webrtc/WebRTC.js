import { getConfig } from "../../core/config.js";
import { EventEmitter } from "node:events";
import {
    createPrivateKey,
    privateDecrypt,
    createDecipheriv,
    randomUUID
} from "node:crypto";
import * as ndc from "node-datachannel";
import { RequestManager } from "./request-manager.js";

class WebRTC extends EventEmitter {
    constructor() {
        super();

        this.sessions = new Map();
        this.requestManager = new RequestManager({
            timeoutMs: getConfig().webrtc?.requestTimeoutMs
        });

        this.token = getConfig().webrtc?.token ?? "ABC123";
        this.iceServers = getConfig().webrtc?.iceServers ?? [];

        if (!getConfig().privateKey) {
            throw new Error("[WebRTC] privateKey não configurada.");
        }

        if (!getConfig().publicKey) {
            throw new Error("[WebRTC] publicKey não configurada.");
        }

        this.privateKey = createPrivateKey(getConfig().privateKey);
        this.publicKey = getConfig().publicKey;
    }

    async createSession() {
        const sessionId = randomUUID();

        const pc = new ndc.PeerConnection(
            `VPS-${sessionId}`,
            {
                iceServers: this.iceServers
            }
        );

        const session = {
            id: sessionId,
            pc,
            dc: null,
            offer: null,
            answerReceived: false,
            connected: false,
            createdAt: Date.now()
        };

        this.sessions.set(sessionId, session);

        pc.onStateChange(state => {
            session.state = state;

            this.emit("state", {
                sessionId,
                state
            });

            if (
                state === "failed" ||
                state === "closed"
            ) {
                session.connected = false;
            }
        });

        pc.onGatheringStateChange(state => {
            this.emit("gathering", {
                sessionId,
                state
            });
        });

        pc.onLocalCandidate(candidate => {
            this.emit("candidate", {
                sessionId,
                candidate
            });
        });

        const offerPromise = new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(
                    new Error(
                        `Timeout gerando Offer: ${sessionId}`
                    )
                );
            }, 15000);

            pc.onLocalDescription((sdp, type) => {
                if (type !== "offer") return;

                clearTimeout(timeout);

                session.offer = sdp;

                this.emit("offer", {
                    sessionId,
                    type,
                    sdp
                });

                resolve(sdp);
            });
        });

        const dc = pc.createDataChannel("vps");

        session.dc = dc;

        this.setupDataChannel(session, dc);

        const offer = await offerPromise;

        return {
            sessionId,
            token: this.token,
            type: "offer",
            offer,
            publicKey: this.publicKey
        };
    }

    setupDataChannel(session, dc) {
        dc.onOpen(() => {
            session.connected = true;

            this.emit("connected", {
                sessionId: session.id
            });

            this.send(
                "Olá HTML! Conexão P2P estabelecida. 🔥",
                session.id
            );
        });

        dc.onMessage(message => {
            const text =
                Buffer.isBuffer(message)
                    ? message.toString()
                    : String(message);

            let parsed;
            try {
                parsed = JSON.parse(text);
            } catch {}

            if (
                parsed?.v === 1 &&
                typeof parsed.type === "string" &&
                parsed.type.startsWith("http.")
            ) {
                void this.requestManager.handle(
                    session.id,
                    text,
                    payload => this.sendRaw(payload, session.id)
                );
                return;
            }

            this.emit("message", {
                sessionId: session.id,
                message: text
            });
        });

        dc.onClosed(() => {
            session.connected = false;
            this.requestManager.closeSession(session.id);

            this.emit("disconnected", {
                sessionId: session.id
            });
        });

        dc.onError(error => {
            this.emit("error", {
                sessionId: session.id,
                error
            });
        });
    }

    async receiveAnswer(input) {
        let envelope;

        try {
            envelope =
                typeof input === "string"
                    ? JSON.parse(input)
                    : input;
        } catch {
            throw new Error(
                "[WebRTC] Answer não é um JSON válido."
            );
        }

        const answer =
            this.decryptAnswer(envelope);

        const {
            sessionId,
            type,
            sdp
        } = answer;

        if (type !== "answer") {
            throw new Error(
                "[WebRTC] Tipo de SDP inválido."
            );
        }

        if (
            typeof sessionId !== "string" ||
            typeof sdp !== "string"
        ) {
            throw new Error(
                "[WebRTC] Answer incompleto."
            );
        }

        const session =
            this.sessions.get(sessionId);

        if (!session) {
            throw new Error(
                "[WebRTC] Sessão inexistente ou expirada."
            );
        }

        if (session.answerReceived) {
            throw new Error(
                "[WebRTC] Answer já recebido."
            );
        }

        if (!session.pc) {
            throw new Error(
                "[WebRTC] PeerConnection indisponível."
            );
        }

        session.pc.setRemoteDescription(
            sdp,
            "answer"
        );

        session.answerReceived = true;

        this.emit("answer", {
            sessionId,
            answer
        });

        return answer;
    }

    decryptAnswer(envelope) {
        const {
            v,
            type,
            sessionId,
            alg,
            ek,
            iv,
            ct
        } = envelope ?? {};

        if (
            v !== 1 ||
            type !== "webrtc-answer" ||
            alg !== "RSA-OAEP-256+A256GCM"
        ) {
            throw new Error(
                "[WebRTC] Envelope criptográfico inválido."
            );
        }

        if (
            typeof sessionId !== "string" ||
            typeof ek !== "string" ||
            typeof iv !== "string" ||
            typeof ct !== "string"
        ) {
            throw new Error(
                "[WebRTC] Envelope incompleto."
            );
        }

        const aesKey = privateDecrypt(
            {
                key: this.privateKey,
                padding: 4,
                oaepHash: "sha256"
            },
            this.fromBase64Url(ek)
        );

        if (aesKey.length !== 32) {
            throw new Error(
                "[WebRTC] Chave AES inválida."
            );
        }

        const encrypted =
            this.fromBase64Url(ct);

        if (encrypted.length < 17) {
            throw new Error(
                "[WebRTC] Ciphertext inválido."
            );
        }

        const tag =
            encrypted.subarray(
                encrypted.length - 16
            );

        const ciphertext =
            encrypted.subarray(
                0,
                encrypted.length - 16
            );

        const decipher = createDecipheriv(
            "aes-256-gcm",
            aesKey,
            this.fromBase64Url(iv)
        );

        const aad = JSON.stringify({
            v,
            type,
            sessionId
        });

        decipher.setAAD(
            Buffer.from(aad, "utf8")
        );

        decipher.setAuthTag(tag);

        const plaintext = Buffer.concat([
            decipher.update(ciphertext),
            decipher.final()
        ]);

        return JSON.parse(
            plaintext.toString("utf8")
        );
    }

    fromBase64Url(value) {
        return Buffer.from(
            value
                .replace(/-/g, "+")
                .replace(/_/g, "/")
                .padEnd(
                    value.length +
                    (4 - value.length % 4) % 4,
                    "="
                ),
            "base64"
        );
    }

    send(message, sessionId = null) {
        const sessions = sessionId
            ? [this.sessions.get(sessionId)]
            : [...this.sessions.values()];

        let sent = 0;

        for (const session of sessions) {
            if (
                !session?.dc ||
                !session.connected
            ) {
                continue;
            }

            session.dc.sendMessage(
                String(message)
            );

            sent++;
        }

        return sent;
    }

    sendRaw(message, sessionId) {
        const session = this.sessions.get(sessionId);
        if (!session?.dc || !session.connected) return false;
        session.dc.sendMessage(String(message));
        return true;
    }

    isConnected(sessionId) {
        return Boolean(
            this.sessions.get(sessionId)?.connected
        );
    }

    getSession(sessionId) {
        return this.sessions.get(sessionId);
    }

    getSessions() {
        return [...this.sessions.values()].map(
            session => ({
                sessionId: session.id,
                connected: session.connected,
                answerReceived:
                    session.answerReceived,
                state: session.state,
                createdAt: session.createdAt
            })
        );
    }

    closeSession(sessionId) {
        const session =
            this.sessions.get(sessionId);

        if (!session) return false;

        try {
            session.dc?.close();
        } catch {}

        try {
            session.pc?.close();
        } catch {}

        this.sessions.delete(sessionId);
        this.requestManager.closeSession(sessionId);

        this.emit("closed", {
            sessionId
        });

        return true;
    }

    closeAll() {
        for (const sessionId of this.sessions.keys()) {
            this.closeSession(sessionId);
        }
    }

    getClientConfig(sessionId, offer) {
        return {
            v: 1,
            type: "webrtc-offer",
            sessionId,
            token: this.token,
            offer,
            publicKey: this.publicKey,
            iceServers: this.iceServers
        };
    }
}

export const webrtc = new WebRTC();

export default WebRTC;
