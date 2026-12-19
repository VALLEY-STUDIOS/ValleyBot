// Confere a sintaxe de arquivos ESM sem executar nada.
import fs from "node:fs";
import vm from "node:vm";

const arquivos = process.argv.slice(2);
let falhas = 0;

for (const arquivo of arquivos) {
  try {
    new vm.SourceTextModule(fs.readFileSync(arquivo, "utf8"), { identifier: arquivo });
  } catch (erro) {
    falhas += 1;
    console.log(`${arquivo}: ${erro.message}`);
  }
}

process.exit(falhas ? 1 : 0);
