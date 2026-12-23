// Pedidos no estilo "painel de views": cada um entrega robos aos poucos, por um tempo.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { MAX } from './motor.js';

const RITMO = { calmo: 60, normal: 25, agitado: 8 }; // segundos entre falas de cada robo
const num = (v, a, b, nome) => { v = Number(v); if (!Number.isFinite(v) || v < a || v > b) throw new Error(`${nome}: use um número de ${a} a ${b}.`); return v; };
const TIPOS = ['views', 'chat', 'ia', 'raid', 'seguidores', 'clipe', 'vod', 'enquete'];
const AVULSO = new Set(['seguidores', 'clipe', 'vod', 'enquete']); // acoes que acontecem uma vez, sem ficar na live
const PADRAO = { tema: '', filtro: 5, seguir: 80, soContas: false, verTela: true };

export class Pedidos {
  constructor(motor, pasta) {
    this.m = motor; this.pasta = pasta; this.lista = []; this.seq = 0; this.ligando = null;
    this.ajustes = { ...PADRAO, ...this.ler('ajustes.json') };
    this.plataforma = this.ler('plataforma.json');
    const g = this.ler('gemini.json'); if (g?.chave) motor.ia.chave = g.chave;
    this.relogio = setInterval(() => this.passo(), 500); this.relogio.unref();
  }
  ler(f) { if (!this.pasta) return null; try { return JSON.parse(readFileSync(join(this.pasta, f), 'utf8')); } catch { return null; } }
  gravar(f, o) {
    if (!this.pasta) return; mkdirSync(this.pasta, { recursive: true });
    const a = join(this.pasta, f); writeFileSync(a + '.tmp', JSON.stringify(o), { mode: 0o600 }); renameSync(a + '.tmp', a);
  }

  async ligar({ url, canal, chave }) {
    url = String(url || '').trim(); canal = String(canal || '').trim();
    // Chave em branco = manter a salva, mas so para o mesmo endereco.
    if (!chave && this.plataforma?.url === url) chave = this.plataforma.chave;
    if (!chave) throw new Error('Informe a chave de teste da plataforma.');
    const nova = { url, canal, chave };
    if (this.m.p) this.desligar();
    await this.m.ligar(nova);
    this.plataforma = nova; this.gravar('plataforma.json', nova); this.m.configurar(this.ajustes);
  }
  desligar() { this.encerrarTudo('interrompido'); this.m.parar(); }
  encerrarTudo(s) { for (const p of this.vivos()) { p.situacao = s; p.terminou = Date.now(); } }
  ativos() { return this.lista.filter((p) => p.situacao === 'ativo'); }
  vivos() { return this.lista.filter((p) => p.situacao === 'ativo' || p.situacao === 'aguardando'); }
  ocupado() { return this.vivos().filter((p) => !AVULSO.has(p.tipo)).reduce((s, p) => s + p.qtd, 0); }

  async chaveGemini(chave) { await this.m.ia.trocarChave(chave); this.gravar('gemini.json', { chave: this.m.ia.chave }); }

  async criar(b) {
    const tipo = b.tipo; if (!TIPOS.includes(tipo)) throw new Error('Escolha o que você quer enviar.');
    if (tipo === 'ia' && !this.m.ia.provedor()) throw new Error('Para usar a IA, cole a chave grátis do Gemini em Ajustes.');
    const alvo = ['clipe', 'vod'].includes(tipo) ? String(b.alvo || '').trim().slice(0, 500) : '';
    if (['clipe', 'vod'].includes(tipo) && !alvo) throw new Error(tipo === 'clipe' ? 'Informe o link ou código do clipe.' : 'Informe o link ou código do vídeo.');
    const votos = tipo === 'enquete' ? Object.entries(b.votos || {}).map(([o, n]) => [String(o), Math.round(num(n || 0, 0, MAX, 'Votos'))]).filter(([, n]) => n) : [];
    if (tipo === 'enquete' && !votos.length) throw new Error('Coloque pelo menos um voto em alguma opção.');
    const qtd = Math.round(num(tipo === 'enquete' ? votos.reduce((s, [, n]) => s + n, 0) : b.qtd, 1, MAX, 'Quantidade'));
    const entrega = tipo === 'raid' ? 3 : num(b.entrega, 1, 3600, 'Entrega em segundos');
    const minutos = AVULSO.has(tipo) ? 0 : b.minutos === 'parar' ? null : num(b.minutos, 1, 1440, 'Duração em minutos');
    const ritmo = RITMO[b.ritmo] ? b.ritmo : 'normal';
    const lista = tipo === 'chat' ? String(b.lista || '').split('\n').map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, 300) : [];
    const clima = ['tranquilo', 'animado', 'zoeiro'].includes(b.clima) ? b.clima : 'variado';
    if (!this.m.p) {
      if (!this.plataforma) throw new Error('Conecte uma plataforma em Ajustes antes de enviar.');
      this.ligando ??= this.ligar(this.plataforma).finally(() => { this.ligando = null; });
      await this.ligando;
    }
    if (!AVULSO.has(tipo)) {
      if (this.ajustes.soContas) await this.m.entrando;
      const vagas = this.m.maximo() - this.ocupado();
      if (qtd > vagas) throw new Error(this.ajustes.soContas ? `Só há ${vagas} contas livres. Conecte mais contas ou permita robôs automáticos em Ajustes.` : `Cabem mais ${vagas} robôs agora. Diminua a quantidade ou pare outro pedido.`);
    }
    let enquete = null;
    if (tipo === 'enquete') {
      const e = await this.m.p.enquete(); if (!e) throw new Error('Não há enquete aberta no canal.');
      if (votos.some(([o]) => !e.opcoes.some((x) => String(x.id) === o))) throw new Error('A enquete mudou. Escolha os votos de novo.');
      enquete = e.id;
    }
    const espera = !AVULSO.has(tipo) && !!b.esperar && this.m.aoVivo !== true;
    if (espera && this.m.aoVivo === null) throw new Error('Essa plataforma não informa quando a live começa.');
    this.m.travado = false; this.m.erro = '';
    const inicio = Date.now();
    const p = { id: ++this.seq, tipo, qtd, entrega, minutos, ritmo, lista, clima, junto: !!b.junto, alvo, enquete, votos, situacao: espera ? 'aguardando' : 'ativo', feito: 0, erros: 0 };
    this.comecar(p, inicio); this.lista.unshift(p); this.lista.length = Math.min(this.lista.length, 200);
    if (AVULSO.has(tipo)) this.avulso(p);
    this.passo();
  }
  // A quantidade vai de `de` ate `qtd` em `rampa` segundos.
  comecar(p, agora) {
    Object.assign(p, { inicio: agora, desde: agora, de: 0, rampa: p.entrega, fim: p.minutos ? agora + (p.entrega + p.minutos * 60) * 1000 : null });
    if (p.tipo === 'raid' && p.situacao === 'ativo') setTimeout(() => { if (p.situacao === 'ativo' && this.m.p) this.m.evento('raid'); }, 3500).unref();
  }
  pararTudo() { for (const p of this.vivos()) this.parar(p.id); }
  async lerEnquete() { this.m.exigir(); return this.m.p.enquete(); }

  // Botoes do Stream Deck: cada um e um link secreto que faz uma acao.
  chaveDeck(nova) {
    if (nova || !this.deck) { this.deck = (!nova && this.ler('deck.json')?.chave) || randomBytes(24).toString('hex'); this.gravar('deck.json', { chave: this.deck }); }
    return this.deck;
  }
  async botao(acao, q) {
    const tipo = { viewbot: 'views', chatbot: 'chat', ia: 'ia', followbot: 'seguidores', raid: 'raid' }[acao];
    if (tipo) { await this.criar({ tipo, qtd: q.get('qtd') || 50, entrega: q.get('chegam') || 10, minutos: q.get('min') || 30, ritmo: 'normal', junto: this.m.aoVivo === true }); return 'Pedido enviado.'; }
    if (acao === 'explosao') { this.m.agitar(q.get('seg') || 15); return 'Chat agitado.'; }
    if (acao === 'reagir') { this.m.exigir(); this.m.evento(q.get('qual') || 'jogada'); return 'Os robôs vão reagir.'; }
    if (acao === 'parar') { this.pararTudo(); return 'Parando tudo.'; }
    throw new Error('Botão desconhecido.');
  }
  // Tamanhos prontos: views, chat e seguidores de uma vez.
  async kit(qual) {
    const k = { ensaio: [50, 15, 20], cheia: [150, 40, 60], pico: [350, 90, 150] }[qual]; if (!k) throw new Error('Tamanho desconhecido.');
    if (this.ocupado() + k[0] + k[1] > MAX) throw new Error(`Esse tamanho passa do limite de ${MAX} robôs. Pare algum pedido antes.`);
    for (const [tipo, qtd] of [['views', k[0]], ['chat', k[1]], ['seguidores', k[2]]]) await this.criar({ tipo, qtd, entrega: 60, minutos: 30, ritmo: 'normal', junto: this.m.aoVivo === true });
  }
  mudar({ id, qtd }) {
    const p = this.vivos().find((x) => x.id === id && !AVULSO.has(x.tipo)); if (!p || (p.fim && p.situacao === 'ativo' && Date.now() >= p.fim)) throw new Error('Esse pedido não pode mais ser mudado.');
    qtd = Math.round(num(qtd, 1, MAX, 'Quantidade')); const vagas = this.m.maximo() - this.ocupado() + p.qtd;
    if (qtd > vagas) throw new Error(`Esse pedido pode ir até ${vagas} robôs agora.`);
    Object.assign(p, { de: p.feito, desde: Date.now(), rampa: Math.max(5, Math.min(p.entrega, 60)), qtd }); this.m.travado = false;
  }
  parar(id) {
    const p = this.vivos().find((x) => x.id === id); if (!p) throw new Error('Esse pedido já terminou.');
    if (p.situacao === 'aguardando') { p.situacao = 'parado'; p.terminou = Date.now(); return; }
    if (AVULSO.has(p.tipo)) { p.situacao = 'parado'; p.terminou = Date.now(); return; }
    p.fim = Math.min(p.fim ?? Infinity, Date.now()); p.parado = true;
  }

  async avulso(p) {
    const urna = p.votos.flatMap(([o, n]) => Array(n).fill(o)); for (let i = urna.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [urna[i], urna[j]] = [urna[j], urna[i]]; }
    const plat = this.m.p; let fila = [];
    try {
      for (let i = 0; i < p.qtd && p.situacao === 'ativo' && this.m.p === plat; i++) {
        if (!fila.length) fila = await this.m.reservar(Math.min(200, p.qtd - i));
        const atraso = p.inicio + (i / p.qtd) * p.entrega * 1000 - Date.now(); if (atraso > 0) await new Promise((r) => setTimeout(r, atraso));
        if (p.situacao !== 'ativo' || this.m.p !== plat) break;
        const s = fila.pop();
        try {
          if (p.tipo === 'seguidores') { await plat.seguir(s); s.segue = true; if (this.m.p === plat) this.m.seguiram++; }
          else if (p.tipo === 'enquete') await plat.votar(s, p.enquete, urna[i]);
          else await plat.assistir(s, p.tipo, p.alvo);
          p.feito++;
        } catch (e) { if (++p.erros >= 10) throw e; }
      }
      if (p.situacao === 'ativo') p.situacao = 'concluido';
    } catch (e) { if (p.situacao === 'ativo') { p.situacao = 'falhou'; p.motivo = e.message; } }
    p.terminou ??= Date.now();
  }

  passo() {
    const agora = Date.now(); let alvo = 0, falam = 0, msgs = 0, ia = false, clima = 'variado', lista = [];
    if (this.m.aoVivo === true) for (const p of this.vivos()) if (p.situacao === 'aguardando') { p.situacao = 'ativo'; this.comecar(p, agora); }
    for (const p of this.ativos()) {
      if (AVULSO.has(p.tipo)) continue;
      if (p.junto && this.m.aoVivo === false && !(p.fim && agora >= p.fim)) p.fim = agora;
      const t = Math.min(1, (agora - p.desde) / 1000 / p.rampa), x = p.de + (p.qtd - p.de) * t; let n = p.qtd >= p.de ? Math.ceil(x) : Math.floor(x);
      if (p.fim && agora >= p.fim) { // vao embora aos poucos
        const saida = Math.min(30, Math.max(5, p.entrega)) * 1000; p.pico ??= p.feito;
        n = Math.floor(p.pico * (1 - (agora - p.fim) / saida));
        if (n <= 0) { p.situacao = p.parado ? 'parado' : 'concluido'; p.terminou = agora; p.feito = p.pico; continue; }
      }
      p.feito = n; alvo += n;
      const f = ['chat', 'ia'].includes(p.tipo) ? n : p.tipo === 'raid' ? Math.ceil(n * .4) : 0;
      falam += f; msgs += f / RITMO[p.ritmo]; if (p.tipo === 'ia') { ia = true; clima = p.clima; } if (p.lista.length) lista = lista.concat(p.lista);
    }
    if (this.m.p) this.m.definir({ alvo, falam, msgs, ia, clima, lista });
  }

  salvarAjustes(b) {
    const a = { tema: String(b.tema || '').slice(0, 300), filtro: num(b.filtro, 0, 100, 'Spam e palavrão'), seguir: num(b.seguir, 0, 100, 'Aceitam seguir'), soContas: !!b.soContas, verTela: !!b.verTela };
    if (a.soContas && !this.ajustes.soContas && this.ocupado()) throw new Error('Pare os pedidos ativos antes de usar só as contas.');
    this.ajustes = a; this.gravar('ajustes.json', a); if (this.m.p) this.m.configurar(a);
  }
  async limpar() { this.m.exigir(); this.encerrarTudo('interrompido'); return this.m.limpar(); }

  estado() {
    const { url, canal } = this.plataforma || {};
    return { ...this.m.estado(), max: MAX, ajustes: this.ajustes, provedorIA: this.m.ia.provedor(), plataforma: url ? { url, canal } : null,
      pedidos: this.lista.map(({ lista, votos, ...p }) => ({ ...p, frases: lista.length, saindo: p.situacao === 'ativo' && !!p.fim && Date.now() >= p.fim })) };
  }
}
