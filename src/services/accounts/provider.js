import net from "node:net";

const SOCKET_PATH = "/create.sock";

function createRandomAccount(callback = () => {}) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(SOCKET_PATH);

    let buffer = "";
    let finished = false;

    function finish(fn, value) {
      if (finished) return;

      finished = true;
      fn(value);
      socket.destroy();
    }

    socket.on("data", (chunk) => {
      buffer += chunk.toString();

      const lines = buffer.split("\n");
      buffer = lines.pop();

      for (const line of lines) {
        if (!line.trim()) continue;

        let data;

        try {
          data = JSON.parse(line);
        } catch {
          continue;
        }

        if (data.type === "success") {
          finish(resolve, data.data);
          continue;
        }

        if (data.type === "error") {
          finish(
            reject,
            new Error(data.message || "Erro ao criar conta.")
          );
          continue;
        }

        callback(data);
      }
    });

    socket.on("error", (error) => {
      finish(reject, error);
    });

    socket.on("close", () => {
      if (!finished) {
        finish(
          reject,
          new Error("Conexão com /create.sock encerrada.")
        );
      }
    });
  });
}

export default createRandomAccount;