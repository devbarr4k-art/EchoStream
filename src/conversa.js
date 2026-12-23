import { um, novaPersona, vestir, proibida, responderPessoa, PAPOS, SOLTAS, EVENTOS } from './falas.js';
const entre = (a, b) => a + Math.random() * (b - a);

// Decide quem fala, o que fala e quando. Nao conhece rede nem plataforma.
export class Conversa {
  constructor(ia) { this.ia = ia; this.personas = new Map(); this.fila = []; this.credito = 0; this.recentes = []; this.historico = []; this.deIA = []; this.tema = ''; this.usarIA = false; this.lista = []; this.clima = 'variado'; this.agito = false; this.contexto = {}; this.agora = ''; this.verTela = null; this.memoria = ''; this.idioma = ''; this.usadas = new Set(); }
  persona(nome) { let p = this.personas.get(nome); if (!p) this.personas.set(nome, p = { ...novaPersona(), ultima: 0 }); return p; }

  // Prefere quem fala mais e quem nao acabou de falar.
  sortear(nomes, fora) {
    let melhor = null, nota = -1; const agora = Date.now();
    for (let i = 0; i < 5; i++) {
      const nome = um(nomes); if (nome === fora) continue;
      const p = this.persona(nome), v = (p.peso + .02) * Math.random() * Math.min(1, (agora - p.ultima) / 8000);
      if (v > nota) { nota = v; melhor = nome; }
    }
    return melhor ?? um(nomes);
  }
  inedita(lista, p) { let t; for (let i = 0; i < 6; i++) { t = vestir(um(lista), p); if (!this.recentes.includes(t)) break; } return t; }
  agendar(nome, texto, ms, tipo = 'normal') { this.fila.push({ nome, texto, tipo, em: Date.now() + ms }); }

  passo(nomes, porSegundo, filtro, dt) {
    if (!nomes.length) { this.fila = []; this.credito = 0; return []; }
    const agora = Date.now(), saida = [], vivos = new Set(nomes);
    this.fila = this.fila.filter((f) => { if (f.em > agora) return true; if (vivos.has(f.nome)) saida.push(f); return false; });
    if (this.usarIA && this.deIA.length < 8) this.pedirIA(nomes);
    // Respostas ja agendadas gastam o mesmo ritmo; so puxamos papo com o que sobra.
    this.credito = porSegundo ? Math.min(this.credito + porSegundo * dt - saida.length, Math.max(1, porSegundo)) : 0;
    this.credito = Math.max(this.credito, -porSegundo * 5);
    while (this.credito >= 1) { this.credito--; saida.push(this.puxar(nomes, filtro, porSegundo)); }
    for (const s of saida) { this.persona(s.nome).ultima = agora; this.recentes.push(s.texto); }
    this.recentes = this.recentes.slice(-15);
    return saida;
  }
  puxar(nomes, filtro, porSegundo) {
    if (!this.lista.length && Math.random() * 100 < filtro) return { nome: this.sortear(nomes), texto: proibida(), tipo: 'filtro' };
    if (this.agito) { const quem = this.sortear(nomes); return { nome: quem, texto: this.inedita(Math.random() < .7 ? EVENTOS.jogada : EVENTOS.engracado, this.persona(quem)), tipo: 'normal' }; }
    if (this.usarIA) {
      const i = this.deIA.findIndex((f) => nomes.includes(f.nome));
      if (i >= 0) return { ...this.deIA.splice(i, 1)[0], tipo: 'normal' };
    }
    const nome = this.sortear(nomes), p = this.persona(nome);
    if (this.lista.length) { // so repete uma frase depois de usar todas
      let novas = this.lista.filter((x) => !this.usadas.has(x)); if (!novas.length) { this.usadas.clear(); novas = this.lista; }
      const t = um(novas); this.usadas.add(t); return { nome, texto: this.trocar(t), tipo: 'normal' };
    }
    if (Math.random() < .3 && nomes.length > 3) {
      const [abre, respostas] = um(PAPOS); let atraso = 0;
      const usadas = [...respostas].sort(() => Math.random() - .5).slice(0, 1 + Math.floor(Math.random() * 3));
      if (this.fila.length < 20 + porSegundo * 5) for (const r of usadas) {
        const quem = this.sortear(nomes, nome); atraso += entre(1800, 5000);
        this.agendar(quem, (Math.random() < .4 ? `@${nome} ` : '') + vestir(r, this.persona(quem)), atraso);
      }
      return { nome, texto: vestir(abre, p), tipo: 'normal' };
    }
    return { nome, texto: this.inedita(SOLTAS, p), tipo: 'normal' };
  }

  // Palavras entre chaves da lista do usuario. O que nao conhecemos fica como esta.
  trocar(t) {
    const v = { canal: this.contexto.canal, views: this.contexto.views, dia: new Date().toLocaleDateString('pt-BR', { weekday: 'long', timeZone: 'America/Sao_Paulo' }), elogio: () => um(['incrível', 'absurda', 'boa demais', 'lendária', 'insana']), comida: () => um(['pizza', 'pastel', 'açaí', 'miojo', 'hambúrguer']), reacao: () => um(['mano', 'nossa', 'que isso', 'caramba', 'eita']) };
    return t.replace(/\{(\w+)\}/g, (x, k) => { const r = Object.hasOwn(v, k) ? v[k] : null; return r == null ? x : String(typeof r === 'function' ? r() : r); });
  }

  // Alguem de verdade falou. Um robo citado com @ sempre responde.
  pessoaFalou(nomes, nome, texto) {
    if (!nomes.length) return;
    const citado = nomes.find((x) => texto.toLowerCase().includes('@' + x.toLowerCase()));
    if (this.usarIA && this.ia.pronta()) { this.pedirIA(nomes, { nome, texto, citado }); return; }
    const quantos = citado ? 1 : 1 + Math.floor(Math.random() * 2); let atraso = 0; const ja = new Set();
    for (let i = 0; i < quantos; i++) {
      const quem = i === 0 && citado ? citado : this.sortear(nomes); if (ja.has(quem)) continue; ja.add(quem);
      atraso += entre(1500, 4000);
      this.agendar(quem, `@${nome} ` + this.inedita(responderPessoa(texto), this.persona(quem)), atraso);
    }
  }
  evento(nomes, qual) {
    if (!EVENTOS[qual]) throw new Error('Evento desconhecido.');
    const n = Math.min(80, Math.ceil(nomes.length * .3)), quem = [...nomes].sort(() => Math.random() - .5).slice(0, n);
    for (const x of quem) this.agendar(x, vestir(um(EVENTOS[qual]), this.persona(x)), 400 + 7000 * Math.random() ** 1.7);
    this.historico.push(`[na live: ${qual}]`);
  }
  ouviu(nome, texto) { this.historico.push(`${nome}: ${texto}`); this.historico = this.historico.slice(-25); }

  async pedirIA(nomes, pessoa) {
    if (!this.ia.pronta(!!pessoa)) return;
    const elenco = new Set(pessoa?.citado ? [pessoa.citado] : []);
    for (let i = 0; i < 40 && elenco.size < 12; i++) elenco.add(this.sortear(nomes));
    this.ia.ocupada = true; // reserva a vez enquanto a imagem chega
    const imagem = this.verTela ? await this.verTela().catch(() => null) : null;
    const falas = await this.ia.gerar({ agora: this.agora, imagem, tema: this.tema, memoria: this.memoria, idioma: this.idioma, clima: this.clima, historico: this.historico, pessoa, elenco: [...elenco].map((nome) => ({ nome, ...this.persona(nome) })) });
    if (!this.usarIA) return;
    if (pessoa) {
      if (!falas.length) return; let atraso = 0;
      for (const f of falas.slice(0, 3)) { atraso += entre(700, 2500); this.agendar(f.nome, f.texto, atraso); }
      this.deIA.push(...falas.slice(3));
    } else this.deIA.push(...falas);
    this.deIA = this.deIA.slice(-60);
  }
}
