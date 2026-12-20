// src/services/p2p/answer.js
// Recebe o "answer" do cliente P2P e conclui a sessão.

import { webrtc } from "../webrtc/WebRTC.js";

export async function receiveAnswer({ code, sock, jid, logger = console }) {

    try {
        const answer =
            await webrtc.receiveAnswer(code);

        console.log(
            `[P2P] Answer recebido: ${answer.sessionId}`
        );

        await sock.sendMessage(
            jid,
            {
                text:
                    "✅ Answer recebido!\n" +
                    "Conectando ao WebView..."
            }
        );

    } catch (err) {
        console.error(
            "[P2P] Erro ao receber Answer:",
            err
        );

        try {
            await sock.sendMessage(
                jid,
                {
                    text:
                        "❌ Código P2P inválido ou expirado."
                }
            );
        } catch {}
    }

    return;
}
