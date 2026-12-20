// src/services/p2p/webview.js
// Envia a WebView P2P (offer WebRTC) e carrega a URL alvo quando conecta.

import * as baileys from "valley-baileys";
import { webrtc } from "../webrtc/WebRTC.js";
import { html } from "./base.js";
import { HttpGateway } from "../webrtc/http-gateway.js";
import { processHtml } from "../webrtc/html-processor.js";

const { generateMessageID } = baileys;

export async function sendWebview({ sock, jid, config, logger = console }) {

    try {
        webrtc.closeAll();

        console.log("[P2P] Criando nova sessão...");

        const session = await webrtc.createSession();

        console.log(
            `[P2P] Sessão criada: ${session.sessionId}`
        );

        console.log("[P2P] Offer gerado.");

        const clientConfig = {
            v: 1,
            type: "webrtc-offer",
            sessionId: session.sessionId,
            token: session.token,
            offer: session.offer,
            publicKey: session.publicKey,
            iceServers: config.webrtc?.iceServers ?? []
        };

        const payload = html.replace(
            "__WEBRTC_CONFIG__",
            JSON.stringify(clientConfig)
        );

        const msgId =
            "message-" + Date.now();

        const msg = {
            messageContextInfo: {
                deviceListMetadata: {},
                deviceListMetadataVersion: 2,

                messageSecret:
                    "0cCzjnQ5ERoqM2QrQ7KjmMfxsyeWYu+61/chr2wioyE=",

                botMetadata: {
                    messageDisclaimerText: "",
                    botResponseId: msgId
                }
            },

            botForwardedMessage: {
                message: {
                    richResponseMessage: {
                        messageType: 1,

                        unifiedResponse: {
                            data: Buffer.from(
                                JSON.stringify({
                                    response_id: msgId,

                                    sections: [
                                        {
                                            view_model: {
                                                primitive: {
                                                    __typename:
                                                        "GenAIaeacdsnwHtmlPrimitive",

                                                    payload,

                                                    trusted_sources: []
                                                },

                                                __typename:
                                                    "GenAISingleLayoutViewModel"
                                            },

                                            __typename:
                                                "GenAISingleLayoutViewModel"
                                        }
                                    ]
                                })
                            ).toString("base64")
                        },

                        contextInfo: {
                            mentionedJid: [],
                            groupMentions: [],
                            statusAttributions: [],

                            forwardingScore: 1,
                            isForwarded: true,

                            forwardedAiBotMessageInfo: {
                                botJid:
                                    "867051314767696@bot"
                            },

                            forwardOrigin: 4
                        }
                    }
                }
            }
        };

        let targetSent = false;
        let targetLoading = false;

        const sendTarget = async () => {
            if (targetSent || targetLoading) return;
            targetLoading = true;

            const targetUrl =
                config.p2p?.targetUrl ??
                config.webrtc?.targetUrl;

            if (!targetUrl) {
                console.error(
                    "[P2P] Nenhuma URL configurada em webrtc.targetUrl ou p2p.targetUrl."
                );
                targetLoading = false;
                return;
            }

            try {
                console.log(`[P2P] Buscando HTML na VPS: ${targetUrl}`);
                const gateway = new HttpGateway({
                    timeoutMs: config.webrtc?.requestTimeoutMs
                });
                const response = await gateway.request({
                    method: "GET",
                    url: targetUrl
                });
                const sourceHtml = Buffer.from(
                    response.bodyBase64,
                    "base64"
                ).toString("utf8");
                const processedHtml = processHtml(
                    sourceHtml,
                    targetUrl
                );
                const sent = webrtc.send(
                    JSON.stringify({
                        v: 1,
                        type: "load-html",
                        url: targetUrl,
                        html: processedHtml
                    }),
                    session.sessionId
                );
                console.log(
                    `[P2P] HTML processado enviado (${sent}): ${targetUrl}`
                );
                if (sent > 0) targetSent = true;
            } catch (error) {
                console.error(
                    `[P2P] Falha ao buscar/processar HTML: ${error.message}`
                );
            } finally {
                targetLoading = false;
            }
        };

        const connectedHandler = data => {
            if (
                data?.sessionId !==
                session.sessionId
            ) {
                return;
            }

            console.log(
                `[P2P] WebView conectada: ${session.sessionId}`
            );

            void sendTarget();
        };

        webrtc.on(
            "connected",
            connectedHandler
        );

        const messageHandler = data => {
            if (
                data?.sessionId !==
                session.sessionId
            ) {
                return;
            }

            console.log(
                `[P2P] WebView → VPS:`,
                data.message
            );

            try {
                const message = JSON.parse(data.message);
                if (message?.type === "hello") void sendTarget();
            } catch {}
        };

        webrtc.on(
            "message",
            messageHandler
        );

        // Os listeners precisam existir antes de entregar o HTML.
        // Caso contrário, uma conexão rápida pode emitir "connected"
        // antes do handler ser registrado e a URL não será enviada.
        await sock.relayMessage(
            jid,
            msg,
            {
                messageId: generateMessageID()
            }
        );

        console.log(
            `[P2P] WebView enviada. Sessão: ${session.sessionId}`
        );

        // Também cobre o caso em que a conexão abriu entre a criação da
        // sessão e o registro dos listeners.
        if (webrtc.isConnected(session.sessionId)) {
            void sendTarget();
        }

        return;

    } catch (err) {

        console.error(
            "[P2P] Erro:",
            err
        );

        try {
            webrtc.closeAll();
        } catch {}

        try {
            await sock.sendMessage(
                jid,
                {
                    text:
                        "⚠️ Não foi possível iniciar o P2P."
                }
            );
        } catch {}

        return;
    }
}
