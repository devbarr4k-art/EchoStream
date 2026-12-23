// Contas de teste conectadas (dados/contas.json).
import { gravarArquivo, lerArquivo } from './cofre.js';

export class Contas {
  constructor(arquivo) { this.arquivo = arquivo; this.lista = (arquivo && lerArquivo(arquivo)) || []; }
  gravar() { if (this.arquivo) gravarArquivo(this.arquivo, this.lista); }
  de(site) { return this.lista.filter((c) => c.site === site); }
  por(c) { this.lista.push(c); this.gravar(); }
  tirar(site, email) { this.lista = this.lista.filter((c) => c.site !== site || c.email !== email); this.gravar(); }
}
