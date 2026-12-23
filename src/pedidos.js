// Pedidos no estilo "painel de views": cada um entrega robos aos poucos, por um tempo.
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { MAX } from './motor.js';
import { gravarArquivo, lerArquivo } from './cofre.js';

const RITMO = { calmo: 60, normal: 25, agitado: 8 }; // segundos entre falas de cada robo
const num = (v, a, b, nome) => { v = Number(v); if (!Number.isFinite(v) || v < a || v > b) throw new Error(`${nome}: use um número de ${a} a ${b}.`); return v; };
const TIPOS = ['views', 'chat', 'ia', 'raid', 'seguidores', 'clipe', 'vod', 'enquete', 'comentario', 'reacao', 'inscricao', 'doacao', 'clipar', 'denuncia'];
const ACAO = new Set(['comentario', 'reacao', 'inscricao', 'doacao', 'clipar', 'denuncia']), COM_LISTA = new Set(['chat', 'comentario', 'doacao', 'denuncia']);
const REACOES = ['like', 'amei', 'risada', 'hype', 'triste'], IDIOMAS = { pt: '', auto: 'auto', en: 'inglês', es: 'espanhol', fr: 'francês', de: 'alemão', it: 'italiano', ja: 'japonês', ko: 'coreano', ru: 'russo' };
const AVULSO = new Set(['seguidores', 'clipe', 'vod', 'enquete', ...ACAO]); // acoes que acontecem uma vez, sem ficar na live
// De onde vem o publico de mentira. A plataforma recebe isso em cada robo e pode mostrar nas estatisticas dela.
const PERFIL = { paises: [['BR', 100]], aparelhos: { web: 55, android: 30, ios: 15 }, origens: { seguindo: 40, navegar: 25, recomendado: 20, busca: 10, direto: 5 }, naLista: 100 };
function lerPerfil(b) {
  const parte = (o, base) => { const r = {}; let t = 0; for (const k of Object.keys(base)) t += r[k] = num(o?.[k] ?? 0, 0, 100, 'Porcentagem'); if (!t) throw new Error('Deixe pelo menos uma opção do público acima de zero.'); return r; };
  const paises = (Array.isArray(b.paises) ? b.paises : []).map((x) => [String(x?.[0] || '').trim().toUpperCase(), num(x?.[1], 1, 100, 'Peso do país')]);
  if (!paises.length || paises.length > 30) throw new Error('Escolha de 1 a 30 países.');
  if (paises.some(([p]) => !/^[A-Z]{2}$/.test(p)) || new Set(paises.map(([p]) => p)).size !== paises.length) throw new Error('Confira os países: cada um aparece uma vez só.');
  return { paises, aparelhos: parte(b.aparelhos, PERFIL.aparelhos), origens: parte(b.origens, PERFIL.origens), naLista: num(b.naLista ?? 100, 0, 100, 'Aparecem na lista') };
}
const PADRAO = { tema: '', memoria: '', perfil: PERFIL, filtro: 5, seguir: 80, soContas: false, verTela: true };

export class Pedidos {
  // limites() diz quanto ainda cabe agora: { robos, chat, acoes }. gastar(n) conta as acoes do dia.
  constructor(motor, pasta, { limites, gastar, completar, raiz } = {}) {
    this.limites = limites || (() => ({ robos: MAX, chat: MAX, acoes: Infinity })); this.gastar = gastar || (() => {}); this.completar = completar || ((x) => x); this.raiz = raiz || pasta;
    this.historia = []; motor.teto = () => this.limites().robos;
    this.m = motor; this.pasta = pasta; this.lista = []; this.seq = 0; this.ligando = null;
    this.ajustes = { ...PADRAO, ...this.ler('ajustes.json') };
    this.plataforma = this.ler('plataforma.json');
    const g = this.raiz && lerArquivo(join(this.raiz, 'gemini.json')); if (g?.chave) motor.ia.chave = g.chave;
    this.espera = this.ler('espera.json') || []; this.guardada = JSON.stringify(this.espera);
    this.relogio = setInterval(() => this.passo(), 500); this.relogio.unref();
  }
  ler(f) { return this.pasta ? lerArquivo(join(this.pasta, f)) : null; }
  gravar(f, o) { if (this.pasta) gravarArquivo(join(this.pasta, f), o); }
  // Pedidos agendados ou que esperam a live continuam depois de reiniciar o servidor.
  guardarEspera() {
    if (this.espera.length) return; const t = JSON.stringify(this.lista.filter((p) => p.situacao === 'aguardando').map((p) => ({ ...p.b, quando: p.quando })));
    if (t !== this.guardada) { this.guardada = t; this.gravar('espera.json', JSON.parse(t)); }
  }
  async retomar() {
    if (!this.espera.length || this.retomando || !this.plataforma || Date.now() < (this.tentarEm || 0)) return;
    this.retomando = true; this.tentarEm = Date.now() + 60000;
    try {
      if (!this.m.p) await this.ligar(this.plataforma);
      const l = this.espera.filter((b) => !b.quando || b.quando > Date.now() - 6e5); this.espera = []; for (const b of l) await this.criar(b).catch(() => {});
    } catch {} finally { this.retomando = false; }
  }

  async ligar({ url, canal, chave, fechado, interno, pronta }) {
    url = String(url || '').trim(); canal = String(canal || '').trim();
    // Chave em branco = manter a salva, mas so para o mesmo endereco.
    if (!chave && this.plataforma?.url === url) chave = this.plataforma.chave;
    if (!chave) throw new Error('Informe a chave de teste da plataforma.');
    const nova = { url, canal, chave, ...(fechado && { fechado }), ...(interno && { interno }), ...(pronta && { pronta }) };
    if (this.m.p) this.desligar();
    try { await this.m.ligar(this.completar(nova)); } catch (e) { this.m.contas.devolver?.(); throw e; }
    this.plataforma = nova; this.gravar('plataforma.json', nova); this.m.configurar(this.ajustes);
  }
  desligar() { this.encerrarTudo('interrompido'); this.m.parar(); }
  encerrarTudo(s) { for (const p of this.vivos()) { p.situacao = s; p.terminou = Date.now(); } }
  ativos() { return this.lista.filter((p) => p.situacao === 'ativo'); }
  vivos() { return this.lista.filter((p) => p.situacao === 'ativo' || p.situacao === 'aguardando'); }
  ocupado() { return this.vivos().filter((p) => !AVULSO.has(p.tipo) && !(p.fim && Date.now() >= p.fim)).reduce((s, p) => s + p.qtd, 0); }
  falando() { return this.vivos().filter((p) => !(p.fim && Date.now() >= p.fim)).reduce((s, p) => s + (['chat', 'ia'].includes(p.tipo) ? p.qtd : 0), 0); }

  async chaveGemini(chave) { await this.m.ia.trocarChave(chave); if (this.raiz) gravarArquivo(join(this.raiz, 'gemini.json'), { chave: this.m.ia.chave }); }

  async criar(b) {
    const tipo = b.tipo; if (!TIPOS.includes(tipo)) throw new Error('Escolha o que você quer enviar.');
    if (tipo === 'ia' && !this.m.ia.provedor()) throw new Error('Para usar a IA, cole a chave grátis do Gemini em Ajustes.');
    const comAlvo = ['clipe', 'vod', 'comentario', 'reacao'].includes(tipo), alvo = comAlvo ? String(b.alvo || '').trim().slice(0, 500) : '';
    if (comAlvo && !alvo) throw new Error(tipo === 'vod' ? 'Informe o link ou código do vídeo.' : 'Informe o link ou código do clipe.');
    const votos = tipo === 'enquete' ? Object.entries(b.votos || {}).slice(0, 50).map(([o, n]) => [String(o), Math.round(num(n || 0, 0, MAX, 'Votos'))]).filter(([, n]) => n) : [];
    if (tipo === 'enquete' && !votos.length) throw new Error('Coloque pelo menos um voto em alguma opção.');
    const qtd = Math.round(num(tipo === 'enquete' ? votos.reduce((s, [, n]) => s + n, 0) : b.qtd, 1, MAX, 'Quantidade'));
    const entrega = tipo === 'raid' ? 3 : num(b.entrega, 1, 3600, 'Entrega em segundos');
    const minutos = AVULSO.has(tipo) ? 0 : b.minutos === 'parar' ? null : num(b.minutos, 1, 1440, 'Duração em minutos');
    const ritmo = RITMO[b.ritmo] || b.ritmo === 'proprio' ? b.ritmo : 'normal', segundos = ritmo === 'proprio' ? num(b.segundos, 3, 600, 'Segundos entre as falas') : RITMO[ritmo];
    const variar = AVULSO.has(tipo) ? 0 : num(b.variar || 0, 0, 35, 'Variação'), rodizio = AVULSO.has(tipo) ? 0 : num(b.rodizio || 0, 0, 240, 'Rodízio em minutos');
    const vezes = tipo === 'raid' ? Math.round(num(b.vezes || 1, 1, 50, 'Número de raids')) : 1, intervalo = vezes > 1 ? num(b.intervalo || 10, 3, 240, 'Intervalo em minutos') : 0;
    const valor = tipo === 'doacao' ? Math.round(num(b.valor || 100, 1, 100000, 'Valor da doação')) : tipo === 'inscricao' ? Math.round(num(b.valor || 1, 1, 3, 'Nível da inscrição')) : tipo === 'reacao' ? (REACOES.includes(b.valor) ? b.valor : 'like') : undefined;
    const idioma = tipo === 'ia' ? IDIOMAS[b.idioma] ?? '' : '', sempre = !AVULSO.has(tipo) && tipo !== 'raid' && !!b.sempre;
    const quando = b.quando ? new Date(b.quando).getTime() : null;
    if (quando !== null && (!Number.isFinite(quando) || quando > Date.now() + 60 * 864e5)) throw new Error('Escolha uma data nos próximos 60 dias.');
    if (tipo === 'comentario' && !String(b.lista || '').trim()) throw new Error('Escreva pelo menos um comentário.');
    const lista = COM_LISTA.has(tipo) ? String(b.lista || '').split('\n').map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, 300) : [];
    const clima = ['tranquilo', 'animado', 'zoeiro'].includes(b.clima) ? b.clima : 'variado';
    if (!this.m.p) {
      if (!this.plataforma) throw new Error('Conecte uma plataforma em Ajustes antes de enviar.');
      this.ligando ??= this.ligar(this.plataforma).finally(() => { this.ligando = null; });
      await this.ligando;
    }
    if (!AVULSO.has(tipo)) {
      if (this.ajustes.soContas) await this.m.entrando;
      const lim = this.limites(), vagas = this.m.maximo() - this.ocupado(), noChat = lim.chat - this.falando();
      if (['chat', 'ia'].includes(tipo) && qtd > noChat) throw new Error(`No seu limite cabem mais ${Math.max(0, noChat)} robôs no chat agora. Diminua a quantidade ou pare outro pedido.`);
      if (qtd > vagas) throw new Error(this.ajustes.soContas ? `Só há ${vagas} contas livres. Conecte mais contas ou permita robôs automáticos em Ajustes.` : `Cabem mais ${Math.max(0, vagas)} robôs agora. Diminua a quantidade ou pare outro pedido.`);
    }
    else { const { acoes } = this.limites(); if (qtd > acoes) throw new Error(`Hoje ainda cabem ${acoes} ações, como seguir e ver clipe. O limite volta amanhã.`); }
    let enquete = null;
    if (tipo === 'enquete') {
      const e = await this.m.p.enquete(); if (!e) throw new Error('Não há enquete aberta no canal.');
      if (votos.some(([o]) => !e.opcoes.some((x) => String(x.id) === o))) throw new Error('A enquete mudou. Escolha os votos de novo.');
      enquete = e.id;
    }
    const daLive = !AVULSO.has(tipo) && (!!b.esperar || sempre) && (this.m.aoVivo !== true || b.depois), futuro = quando !== null && quando > Date.now(), espera = daLive || futuro;
    if ((daLive || sempre) && this.m.aoVivo === null) throw new Error('Essa plataforma não informa quando a live começa.');
    this.m.travado = false; this.m.erro = '';
    const inicio = Date.now(); if (AVULSO.has(tipo)) this.gastar(qtd);
    const p = { b, segundos, variar, rodizio, vezes, intervalo, valor, idioma, sempre, quando: futuro ? quando : null, daLive, depois: !!b.depois, id: ++this.seq, tipo, qtd, entrega, minutos, ritmo, lista, clima, junto: !!b.junto || sempre, alvo, enquete, votos, situacao: espera ? 'aguardando' : 'ativo', feito: 0, erros: 0 };
    this.comecar(p, inicio); this.lista.unshift(p); this.lista.length = Math.min(this.lista.length, 200);
    if (AVULSO.has(tipo) && !espera) this.avulso(p);
    this.passo(); return p.id;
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
  // Manda de novo um pedido que ja passou.
  repetir(id) { const p = this.lista.find((x) => x.id === id); if (!p) throw new Error('Esse pedido não existe mais.'); return this.criar({ ...p.b, quando: null, depois: false }); }
  // Views, robos e chat de minuto em minuto nas ultimas 24 horas, para abrir no Excel.
  relatorio() { return '\ufeffHorário;Robôs;Views esperadas;Views no site;Mensagens entregues;Mensagens perdidas;Quedas;Atraso do chat (ms)\r\n' + this.historia.map((h) => [new Date(h.t).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }).replace(',', ''), h.robos, h.esperado, h.site ?? '', h.recebidas, h.perdidas, h.quedas, h.p95 ?? ''].join(';')).join('\r\n'); }
  // Tamanhos prontos: views, chat e seguidores de uma vez.
  async kit(qual) {
    const k = { mini: [30, 10, 10], ensaio: [50, 15, 20], cheia: [150, 40, 60], pico: [350, 90, 150] }[qual]; if (!k) throw new Error('Tamanho desconhecido.');
    if (this.ocupado() + k[0] + k[1] > this.m.maximo() || this.falando() + k[1] > this.limites().chat) throw new Error('Esse tamanho passa do seu limite. Escolha um menor ou pare algum pedido antes.');
    for (const [tipo, qtd] of [['views', k[0]], ['chat', k[1]], ['seguidores', k[2]]]) await this.criar({ tipo, qtd, entrega: 60, minutos: 30, ritmo: 'normal', junto: this.m.aoVivo === true });
  }
  mudar({ id, qtd }) {
    const p = this.vivos().find((x) => x.id === id && !AVULSO.has(x.tipo)); if (!p || (p.fim && p.situacao === 'ativo' && Date.now() >= p.fim)) throw new Error('Esse pedido não pode mais ser mudado.');
    qtd = Math.round(num(qtd, 1, MAX, 'Quantidade')); const vagas = this.m.maximo() - this.ocupado() + p.qtd;
    if (qtd > vagas) throw new Error(`Esse pedido pode ir até ${vagas} robôs agora.`);
    if (['chat', 'ia'].includes(p.tipo) && qtd > this.limites().chat - this.falando() + p.qtd) throw new Error('Essa quantidade passa do seu limite de robôs no chat.');
    Object.assign(p, { b: { ...p.b, qtd }, de: p.feito, desde: Date.now(), rampa: Math.max(5, Math.min(p.entrega, 60)), qtd }); this.m.travado = false;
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
        const atraso = p.inicio + ((i + Math.random()) / p.qtd) * p.entrega * 1000 - Date.now(); if (atraso > 0) await new Promise((r) => setTimeout(r, atraso));
        if (p.situacao !== 'ativo' || this.m.p !== plat) break;
        const s = fila.pop();
        try {
          if (p.tipo === 'seguidores') { await plat.seguir(s); s.segue = true; if (this.m.p === plat) this.m.seguiram++; }
          else if (p.tipo === 'enquete') await plat.votar(s, p.enquete, urna[i]);
          else if (ACAO.has(p.tipo)) await plat.acao(s, p.tipo, { alvo: p.alvo || undefined, valor: p.valor, texto: p.lista.length ? this.m.conversa.trocar(p.lista[i % p.lista.length]) : undefined });
          else await plat.assistir(s, p.tipo, p.alvo);
          p.feito++;
        } catch (e) { if (++p.erros >= 10) throw e; }
      }
      if (p.situacao === 'ativo') p.situacao = 'concluido';
    } catch (e) { if (p.situacao === 'ativo') { p.situacao = 'falhou'; p.motivo = e.message; } }
    p.terminou ??= Date.now();
  }

  passo() {
    const agora = Date.now(); this.retomar(); this.anotar(agora); let rodizio = 0, idioma = '', alvo = 0, falam = 0, msgs = 0, ia = false, clima = 'variado', lista = [];
    for (const p of this.vivos()) if (p.situacao === 'aguardando') {
      if (this.m.aoVivo === false) p.depois = false; // a live anterior acabou: a proxima vale
      if (p.quando && agora < p.quando) continue;
      if (p.daLive && (p.depois || this.m.aoVivo !== true)) continue;
      if (!this.m.p) { if (agora > (this.religarEm || 0) && this.plataforma) { this.religarEm = agora + 60000; this.ligar2(); } continue; }
      p.situacao = 'ativo'; this.comecar(p, agora); if (AVULSO.has(p.tipo)) this.avulso(p);
    }
    for (const p of this.ativos()) {
      if (AVULSO.has(p.tipo)) continue;
      if (p.junto && this.m.aoVivo === false && !(p.fim && agora >= p.fim)) p.fim = agora;
      const t = Math.min(1, (agora - p.desde) / 1000 / p.rampa), x = p.de + (p.qtd - p.de) * t; let n = p.qtd >= p.de ? Math.ceil(x) : Math.floor(x);
      if (p.fim && agora >= p.fim) { // vao embora aos poucos
        const saida = Math.min(30, Math.max(5, p.entrega)) * 1000; p.pico ??= p.feito;
        n = Math.floor(p.pico * (1 - (agora - p.fim) / saida));
        if (n <= 0) { p.situacao = p.parado ? 'parado' : 'concluido'; p.terminou = agora; p.feito = p.pico; if (p.sempre && !p.parado) this.criar({ ...p.b, quando: null, depois: this.m.aoVivo !== false }).catch((e) => { this.m.erro = 'Não deu para repetir o pedido na próxima live: ' + e.message; }); continue; }
      }
      p.feito = n;
      if (p.vezes > 1 && !p.fila && !p.parado && agora >= p.inicio + p.intervalo * 60000) { // proxima raid da serie
        p.fila = true; p.fim = Math.min(p.fim ?? Infinity, agora); this.criar({ ...p.b, quando: null, vezes: p.vezes - 1 }).catch((e) => { this.m.erro = 'A próxima raid não saiu: ' + e.message; });
      }
      if (p.variar && t === 1) n = Math.max(1, Math.round(n * (1 - p.variar / 100 * (.5 + .32 * Math.sin(agora / 41000 + p.id) + .18 * Math.sin(agora / 13700 + p.id * 2)))));
      if (p.rodizio) rodizio = rodizio ? Math.min(rodizio, p.rodizio) : p.rodizio;
      alvo += n;
      const f = ['chat', 'ia'].includes(p.tipo) ? n : p.tipo === 'raid' ? Math.ceil(n * .4) : 0;
      falam += f; msgs += f / p.segundos; if (p.tipo === 'ia') { ia = true; clima = p.clima; idioma = p.idioma; } if (p.lista.length) lista = lista.concat(p.lista);
    }
    if (this.m.p) this.m.definir({ alvo, falam, msgs, ia, clima, lista, idioma, rodizio });
    this.guardarEspera();
  }
  ligar2() { this.ligando ??= this.ligar(this.plataforma).catch((e) => { this.m.erro = e.message; }).finally(() => { this.ligando = null; }); }
  anotar(agora) {
    if (!this.m.p || agora < (this.anotarEm || 0)) return; this.anotarEm = agora + 60000; const m = this.m;
    this.historia.push({ t: agora, robos: m.ativos.size, esperado: m.esperado(), site: m.viewsSite, recebidas: m.recebidas, perdidas: m.perdidas, quedas: m.quedas, p95: m.p95() }); if (this.historia.length > 1440) this.historia.shift();
  }
  fechar() { clearInterval(this.relogio); this.m.parar(); }

  salvarAjustes(b) {
    const a = { tema: String(b.tema || '').slice(0, 300), memoria: String(b.memoria ?? this.ajustes.memoria ?? '').slice(0, 1000), perfil: b.perfil ? lerPerfil(b.perfil) : this.ajustes.perfil, filtro: num(b.filtro, 0, 100, 'Spam e palavrão'), seguir: num(b.seguir, 0, 100, 'Aceitam seguir'), soContas: !!b.soContas, verTela: !!b.verTela };
    if (a.soContas && !this.ajustes.soContas && this.ocupado()) throw new Error('Pare os pedidos ativos antes de usar só as contas.');
    this.ajustes = a; this.gravar('ajustes.json', a); if (this.m.p) this.m.configurar(a);
  }
  async limpar() { this.m.exigir(); this.encerrarTudo('interrompido'); return this.m.limpar(); }

  estado() {
    const { url, canal } = this.plataforma || {};
    return { ...this.m.estado(), max: Math.max(0, this.m.maximo()), maxChat: Math.min(this.limites().chat, MAX), relatorio: this.historia.length > 0, ajustes: this.ajustes, provedorIA: this.m.ia.provedor(), plataforma: url ? { url, canal, pronta: this.plataforma.pronta, interno: this.plataforma.interno } : null,
      pedidos: this.lista.map(({ b, lista, votos, ...p }) => ({ ...p, frases: lista.length, saindo: p.situacao === 'ativo' && !!p.fim && Date.now() >= p.fim })) };
  }
}
