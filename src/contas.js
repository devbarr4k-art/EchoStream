// Contas de teste conectadas, guardadas so neste computador (dados/contas.json).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export class Contas {
  constructor(arquivo) {
    this.arquivo = arquivo; this.lista = [];
    if (arquivo) try { this.lista = JSON.parse(readFileSync(arquivo, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw new Error(`Não consegui ler ${arquivo}. Corrija ou renomeie o arquivo.`); }
  }
  gravar() {
    if (!this.arquivo) return;
    mkdirSync(dirname(this.arquivo), { recursive: true });
    writeFileSync(this.arquivo + '.tmp', JSON.stringify(this.lista, null, 1), { mode: 0o600 });
    renameSync(this.arquivo + '.tmp', this.arquivo);
  }
  de(site) { return this.lista.filter((c) => c.site === site); }
  por(c) { this.lista.push(c); this.gravar(); }
  tirar(site, email) { this.lista = this.lista.filter((c) => c.site !== site || c.email !== email); this.gravar(); }
}
