// Uma casa por cliente: canais, robos, contas e chaves separados. A casa "equipe" e a de voces, sem limite de plano.
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { Motor, MAX } from './motor.js';
import { Pedidos } from './pedidos.js';
import { Contas } from './contas.js';
import { IA } from './ia.js';
import { Aviso, igual } from './acesso.js';
import { gravarArquivo, lerArquivo } from './cofre.js';

const resumo = (t) => createHash('sha256').update(t).digest('hex');

// Contas do cliente mais as emprestadas pela equipe na plataforma pronta. O cliente nunca ve o e-mail nem a senha delas.
class ContasDaCasa extends Contas {
  constructor(arquivo, emprestar) { super(arquivo); this.emprestar = emprestar; this.emprestadas = []; }
  pegar(site, n) { this.emprestadas = this.emprestar.pegar(site, n); }
  devolver() { this.emprestar.devolver(this.emprestadas); this.emprestadas = []; }
  de(site) { return [...super.de(site), ...this.emprestadas.filter((c) => c.site === site)]; }
}

export class Casa {
  constructor(casas, id, pasta) {
    Object.assign(this, { casas, id, pasta }); this.equipe = id === 'equipe';
    this.ia = this.equipe ? new IA() : new IA(null, { chave: '', propria: true });
    this.lista = lerArquivo(join(pasta, 'canais.json')) || [{ id: 1, nome: 'Canal 1' }]; this.uso = lerArquivo(join(pasta, 'uso.json')) || {}; this.api = lerArquivo(join(pasta, 'api.json'))?.resumo || null;
    this.canais = new Map(); for (const c of this.lista) this.montar(c);
  }
  montar({ id }) {
    const pasta = id === 1 ? this.pasta : join(this.pasta, 'canal-' + id), arq = join(pasta, 'contas.json');
    const contas = this.equipe ? new Contas(arq) : new ContasDaCasa(arq, this.casas.emprestimo), motor = new Motor(this.ia, contas);
    const d = new Pedidos(motor, pasta, { raiz: this.pasta, limites: () => this.limites(id), gastar: (n) => this.gastar(n), completar: (p) => this.casas.completar(this, id, p) });
    this.canais.set(id, d); return d;
  }
  canal(n) { return this.canais.get(Number(n) || 1) || this.canais.get(1); }
  numero(d) { for (const [n, x] of this.canais) if (x === d) return n; }
  plano() { return this.equipe ? { robos: MAX, chat: MAX, canais: 20, acoes: Infinity } : this.casas.planoDe(this.id); }
  usado() { return [...this.canais.values()].reduce((s, d) => s + Math.max(d.ocupado(), d.m.ativos.size), 0); }
  limites(n) {
    const p = this.plano(); let robos = p.robos, chat = p.chat; for (const [k, d] of this.canais) if (k !== n) { robos -= d.ocupado(); chat -= d.falando(); }
    const meu = this.canais.get(n), resto = MAX - this.casas.usado() + Math.max(meu?.ocupado() || 0, meu?.m.ativos.size || 0); // o servidor inteiro tambem tem limite
    return { robos: Math.max(0, Math.min(robos, resto)), chat: Math.max(0, chat), acoes: this.equipe ? Infinity : Math.max(0, p.acoes - (this.uso.dia === hoje() ? this.uso.n : 0)) };
  }
  gastar(n) { if (this.equipe) return; if (this.uso.dia !== hoje()) this.uso = { dia: hoje(), n: 0 }; this.uso.n += n; gravarArquivo(join(this.pasta, 'uso.json'), this.uso); }

  novoCanal(nome) {
    const max = this.plano().canais; if (this.lista.length >= max) throw new Aviso(`Seu plano vai até ${max} ${max === 1 ? 'canal' : 'canais'}.`);
    const c = { id: Math.max(...this.lista.map((x) => x.id)) + 1, nome: nomear(nome) }; this.lista.push(c); this.montar(c); this.gravar(); return c.id;
  }
  renomear(id, nome) { const c = this.lista.find((x) => x.id === Number(id)); if (!c) throw new Aviso('Canal não encontrado.'); c.nome = nomear(nome); this.gravar(); }
  tirarCanal(id) {
    id = Number(id); if (id === 1) throw new Aviso('O primeiro canal não pode ser tirado. Você pode mudar o nome dele.');
    const d = this.canais.get(id); if (!d) throw new Aviso('Canal não encontrado.');
    d.desligar(); d.fechar(); d.espera = []; d.plataforma = null; d.m.contas.lista = []; d.m.contas.gravar(); d.gravar('plataforma.json', null); d.gravar('espera.json', []);
    this.canais.delete(id); this.lista = this.lista.filter((x) => x.id !== id); this.gravar();
  }
  gravar() { gravarArquivo(join(this.pasta, 'canais.json'), this.lista); }
  // Chave da API: aparece uma vez, aqui fica so o resumo.
  novaApi() { const c = randomBytes(24).toString('hex'); this.api = resumo(c); gravarArquivo(join(this.pasta, 'api.json'), { resumo: this.api }); return `es_${this.id}_${c}`; }
  parar() { for (const d of this.canais.values()) if (d.m.p) d.desligar(); }
}
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const nomear = (n) => { n = String(n || '').trim().slice(0, 40); if (!n) throw new Aviso('Dê um nome para o canal.'); return n; };

export class Casas {
  constructor({ pasta, exemplo, clientes }) {
    Object.assign(this, { pasta, exemplo, clientes }); this.mapa = new Map(); this.prontas = lerArquivo(join(pasta, 'prontas.json')) || []; const emUso = new Set();
    this.emprestimo = {
      pegar: (site, n) => { const l = [...this.equipe.canais.values()].flatMap((d) => d.m.contas.de(site)).filter((c) => !emUso.has(c.site + c.email)).slice(0, n).map((c) => ({ ...c, emprestada: true })); for (const c of l) emUso.add(c.site + c.email); return l; },
      devolver: (l) => { for (const c of l) emUso.delete(c.site + c.email); },
    };
    this.equipe = new Casa(this, 'equipe', pasta); this.mapa.set('equipe', this.equipe);
  }
  planoDe(id) { return this.clientes?.limites(id) || { robos: 0, chat: 0, canais: 1, acoes: 0 }; }
  usado() { let n = 0; for (const c of this.mapa.values()) n += c.usado(); return n; }
  de(id) { let c = this.mapa.get(id); if (!c) this.mapa.set(id, c = new Casa(this, id, join(this.pasta, 'clientes', id))); return c; }
  // Preenche a chave que nao fica guardada com o cliente: a da live de exemplo e a das plataformas prontas.
  completar(casa, n, p) {
    if (p.interno) return { ...p, url: this.exemplo.url, chave: this.exemplo.chave, canal: casa.equipe && n === 1 ? 'teste' : `${casa.id}-${n}`, fechado: false };
    if (!p.pronta) return { ...p, fechado: !casa.equipe };
    const x = this.prontas.find((y) => y.id === p.pronta); if (!x) throw new Error('Essa plataforma não está mais disponível.');
    casa.canal(n).m.contas.devolver?.(); casa.canal(n).m.contas.pegar?.(new URL(x.url).origin + new URL(x.url).pathname.replace(/\/$/, ''), Math.min(casa.plano().chat, 100));
    return { ...p, url: x.url, chave: x.chave, fechado: false };
  }
  ligar(casa, d, b) {
    if (b.exemplo) return d.ligar({ url: this.exemplo.url, canal: 'exemplo', chave: '-', interno: true });
    if (b.pronta) { const x = this.prontas.find((y) => y.id === b.pronta); if (!x) throw new Aviso('Escolha uma plataforma da lista.'); return d.ligar({ url: x.url, canal: b.canal, chave: '-', pronta: x.id }); }
    return d.ligar({ url: b.url, canal: b.canal, chave: b.chave, fechado: !casa.equipe });
  }
  // Plataformas que a equipe deixa prontas: o cliente so digita o canal.
  porPronta({ nome, url, chave }) {
    nome = String(nome || '').trim().slice(0, 40); url = String(url || '').trim(); chave = String(chave || '').trim(); if (!nome || !chave) throw new Aviso('Preencha o nome, o endereço e a chave.');
    let u; try { u = new URL(url); } catch { throw new Aviso('Endereço inválido.'); } if (!/^https?:$/.test(u.protocol)) throw new Aviso('Endereço inválido.');
    if (this.prontas.length >= 50) throw new Aviso('O limite é de 50 plataformas.');
    this.prontas.push({ id: randomBytes(6).toString('hex'), nome, url, chave }); this.gravarProntas();
  }
  tirarPronta(id) {
    this.prontas = this.prontas.filter((x) => x.id !== id); this.gravarProntas();
    for (const c of this.mapa.values()) for (const d of c.canais.values()) if (d.plataforma?.pronta === id && d.m.p) d.desligar();
  }
  gravarProntas() { gravarArquivo(join(this.pasta, 'prontas.json'), this.prontas); }
  porApi(t) { const m = /^es_([a-z0-9]{6,32})_([a-f0-9]{48})$/.exec(t || ''); if (!m || (m[1] !== 'equipe' && !this.clientes?.por(m[1]))) return null; const c = this.de(m[1]); return c.api && igual(c.api, resumo(m[2])) ? c : null; }
  // Quem perdeu o acesso para na hora; quem tem pedido esperando volta a ser vigiado depois de reiniciar.
  vigiar() { for (const [id, c] of this.mapa) if (id !== 'equipe' && !this.planoDe(id).robos) c.parar(); }
  parar() { for (const c of this.mapa.values()) c.parar(); }
}
