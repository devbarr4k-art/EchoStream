import { novoRobo } from './falas.js';
import { Conversa } from './conversa.js';
import { IA } from './ia.js';
import { Contas } from './contas.js';
import { Plataforma } from './conector.js';

export const MAX = Number(process.env.MAX_ROBOS || 5000);
const PASSO = 100, PERDIDA = 10000;
const limitar = (v, a, b) => { v = Number(v); if (!Number.isFinite(v)) throw new Error('Preencha os campos com números.'); return Math.min(b, Math.max(a, v)); };

export class Motor {
  constructor(ia = new IA(), contas = new Contas()) { this.teto = () => MAX; this.perfil = null; this.ia = ia; this.contas = contas; this.zerar(); this.relogio = null; }

  zerar() {
    this.p = null; this.canal = ''; this.base = 0; this.viewsSite = null;
    this.alvo = 0; this.porSegundo = 10; this.msgs = 0; this.filtro = 0;
    this.ativos = new Map(); this.abrindo = new Map(); this.livres = [];
    this.criando = false; this.observador = null; this.credito = 0;
    this.conversa = new Conversa(this.ia); this.nomes = new Map(); this.meus = new Set(); this.pctSeguir = 100; this.soSeguidores = false;
    this.logadas = new Map(); this.errosConta = new Map(); this.soContas = false; this.falam = null; // null = todos falam
    // e-mail -> sessao | motivo
    this.falhas = 0; this.erro = ''; this.travado = false; this.erroStatus = ''; this.aoVivo = null; this.agitoAte = 0; this.log = []; this.seq = 0;
    this.zerarNumeros();
  }
  zerarNumeros() {
    this.enviadas = this.recebidas = this.perdidas = this.quedas = 0;
    this.barradas = this.passaram = this.pessoas = this.seguiram = this.bloqueadas = 0;
    this.lat = []; this.pend = new Map(); this.limite = null; this.serie = [];
  }

  async ligar(cfg) {
    if (this.p) throw new Error('Já está conectado. Desconecte primeiro.');
    const canal = String(cfg.canal || '').trim();
    if (!canal) throw new Error('Informe o canal.');
    let p; try { p = new Plataforma({ url: cfg.url, chave: String(cfg.chave || ''), canal, fechado: !!cfg.fechado }); }
    catch (e) { throw new Error(e.code === 'ERR_INVALID_URL' ? 'Endereço inválido.' : e.message); }
    const s = await p.status();
    if (this.p) throw new Error('Já está conectado. Desconecte primeiro.');
    this.zerar(); this.rodizio = 0; this.troca = 0;
    this.aoVivo = typeof s.aoVivo === 'boolean' ? s.aoVivo : null;
    this.p = p; this.canal = canal; this.base = this.viewsSite = s.views;
    this.ultimo = Date.now();
    this.relogio = setInterval(() => this.passo(), PASSO);
    this.lento = setInterval(() => this.medir(), 1000);
    try { await this.abrirObservador(); } catch (e) { this.parar(); throw e; }
    this.entrando = this.entrarTodas();
  }

  // Entra nas contas salvas desta plataforma, poucas por vez para nao parecer ataque de login.
  async entrarTodas() {
    const p = this.p, fila = this.contas.de(p.base);
    const um = async () => { for (let c; this.p === p && (c = fila.shift());) try { this.logou(c.email, await p.entrar(c), p); } catch (e) { if (this.p === p) this.errosConta.set(c.email, e.message); } };
    await Promise.all([um(), um(), um()]);
  }
  logou(email, sessao, p) {
    if (this.p !== p || !this.contas.de(p.base).some((c) => c.email === email)) return;
    sessao = { id: sessao.id, nome: sessao.nome, wsUrl: sessao.wsUrl, conta: email };
    if (!sessao.id || !sessao.nome || !sessao.wsUrl) throw new Error('A plataforma não devolveu a sessão da conta.');
    this.errosConta.delete(email); this.logadas.set(email, sessao); this.meus.add(sessao.nome); this.livres.push(sessao);
  }
  async conta({ nome, email, senha }, nova) {
    this.exigir(); const p = this.p;
    email = String(email || '').trim().toLowerCase(); senha = String(senha || ''); nome = String(nome || '').trim();
    if (!/^\S+@\S+$/.test(email) || !senha) throw new Error('Preencha o e-mail e a senha.');
    if (nova && !nome) throw new Error('Preencha o nome de usuário para criar a conta.');
    if (this.logadas.has(email)) throw new Error('Essa conta já está conectada.');
    const sessao = nova ? await p.criarConta({ nome, email, senha }) : await p.entrar({ email, senha });
    if (this.p !== p) throw new Error('A conexão com a plataforma mudou. Tente de novo.');
    if (this.logadas.has(email)) throw new Error('Essa conta já está conectada.');
    this.contas.tirar(p.base, email); this.contas.por({ site: p.base, email, senha, nome: sessao.nome });
    this.logou(email, sessao, p);
  }
  // Esquece a conta no simulador. Na plataforma ela continua existindo.
  esquecer(email) {
    this.exigir(); const s = this.logadas.get(email);
    this.contas.tirar(this.p.base, email); this.logadas.delete(email); this.errosConta.delete(email);
    this.livres = this.livres.filter((x) => x.conta !== email);
    const r = s && (this.ativos.get(s.id) || this.abrindo.get(s.id)); if (r) { this.sair(r); this.alvo = Math.max(0, this.alvo - 1); }
  }
  maximo() { return this.soContas ? Math.min(this.logadas.size, this.teto()) : this.teto(); }

  // Um espectador que so escuta: mede o atraso e o que foi entregue.
  async abrirObservador() {
    const p = this.p;
    const [sessao] = await p.criarRobos([{ ...novoRobo(), nome: 'sim_observador' }]);
    this.meus.add(sessao.nome);
    await new Promise((ok, erro) => {
      let aberto = false;
      const c = p.conectar(sessao, {
        abriu: () => { aberto = true; this.observador = c; ok(); },
        fechou: () => {
          if (!aberto) return erro(new Error('A porta de teste respondeu, mas o chat não aceitou a conexão.'));
          if (this.observador === c) { this.observador = null; this.pend.clear(); this.erro = 'O observador caiu: atraso e perdas pararam de ser medidos. Desconecte e conecte de novo.'; }
        },
        mensagem: (m) => this.chegou(m),
      });
    });
  }

  ajustar({ alvo, segundos, msgs, filtro, tema, ia, seguir = 100, soContas }) {
    this.exigir();
    const a = Math.round(limitar(alvo, 0, MAX)), s = limitar(segundos, 1, 3600);
    const m = limitar(msgs, 0, 500), f = limitar(filtro, 0, 100);
    this.pctSeguir = limitar(seguir, 0, 100);
    if (soContas && a > this.logadas.size) throw new Error(`Só há ${this.logadas.size} contas conectadas. Diminua os robôs, conecte mais contas ou desmarque "Usar só as contas".`);
    this.soContas = !!soContas;
    if (soContas) {
      this.livres = this.livres.filter((x) => x.conta);
      for (const r of [...this.ativos.values(), ...this.abrindo.values()]) if (!r.sessao.conta) this.sair(r);
    }
    this.conversa.tema = String(tema || '').slice(0, 300); this.conversa.usarIA = !!ia;
    if (!ia) this.conversa.deIA = [];
    this.alvo = a; this.msgs = m; this.filtro = f; this.falhas = 0; this.erro = '';
    this.porSegundo = Math.max(.1, Math.abs(a - this.ativos.size) / s);
  }
  configurar({ tema, memoria, perfil, filtro, seguir, soContas, verTela }) {
    this.conversa.tema = tema; this.conversa.memoria = memoria || ''; this.perfil = perfil || null; this.conversa.verTela = verTela ? () => this.p.imagem() : null;
    this.filtro = filtro; this.pctSeguir = seguir; this.soContas = soContas;
    if (soContas) this.livres = this.livres.filter((x) => x.conta);
  }
  // Usado pelos pedidos, que recalculam os totais o tempo todo.
  definir({ alvo, falam, msgs, ia, clima, lista, idioma = '', rodizio = 0 }) {
    const c = this.conversa; c.idioma = idioma; this.rodizio = rodizio; c.usarIA = ia; c.clima = clima; c.lista = lista; if (!ia) c.deIA = [];
    alvo = Math.min(alvo, this.maximo());
    if (alvo < this.alvo || !alvo) this.travado = false;
    if (this.travado) return;
    this.alvo = alvo; this.falam = falam; this.msgs = msgs;
    this.porSegundo = Math.max(10, Math.abs(alvo - this.ativos.size) * 2);
  }
  // O streamer conta o que esta acontecendo; a IA usa nas proximas falas.
  rolando(texto) { this.exigir(); this.conversa.agora = String(texto || '').trim().slice(0, 300); this.conversa.deIA = []; }
  // Muitas mensagens curtas por alguns segundos.
  agitar(segundos) {
    this.exigir(); if (!this.falantes().length) throw new Error('Nenhum robô no chat agora. Envie um pedido de Chat primeiro.');
    this.agitoAte = Date.now() + Math.round(limitar(segundos, 5, 60)) * 1000;
  }
  // Voce escreve, o robo escolhido (ou um qualquer) envia.
  falarComo(nome, texto) {
    this.exigir(); texto = String(texto || '').trim().slice(0, 300); if (!texto) throw new Error('Escreva a mensagem.');
    const nomes = this.falantes(); if (!nomes.length) throw new Error('Nenhum robô no chat agora. Envie um pedido de Chat primeiro.');
    nome = String(nome || '').trim(); if (nome && !nomes.includes(nome)) throw new Error('Esse robô não está no chat agora.');
    nome ||= this.conversa.sortear(nomes); this.mandar(this.nomes.get(nome), { texto: this.conversa.trocar(texto), tipo: 'normal' });
  }
  // Robos novos para um pedido de seguidores. Depois eles tambem podem entrar na live.
  async reservar(n) {
    this.exigir(); const p = this.p, s = await p.criarRobos(Array.from({ length: n }, () => novoRobo(this.perfil)));
    if (this.p === p) for (const x of s) { this.meus.add(x.nome); if (!this.soContas) this.livres.unshift(x); }
    return [...s];
  }
  raid(qtd) {
    this.exigir();
    this.alvo = Math.round(Math.min(this.maximo(), this.alvo + limitar(qtd, 1, MAX)));
    this.porSegundo = Math.max(1, (this.alvo - this.ativos.size) / 3); // todo mundo em ~3s
    this.falhas = 0; this.erro = '';
    const c = this.conversa; setTimeout(() => { if (this.conversa === c && this.p) c.evento([...this.nomes.keys()], 'raid'); }, 3000);
  }
  evento(qual) { this.exigir(); this.conversa.evento(this.falantes(), qual); }
  exigir() { if (!this.p) throw new Error('Conecte na plataforma primeiro.'); }

  passo() {
    const agora = Date.now(), dt = Math.min(1, (agora - this.ultimo) / 1000); this.ultimo = agora;
    const total = this.ativos.size + this.abrindo.size;
    if (total !== this.alvo) {
      this.credito = Math.min(this.credito + this.porSegundo * dt, Math.max(1, this.porSegundo));
      let n = Math.min(Math.floor(this.credito), Math.abs(this.alvo - total));
      if (total < this.alvo) {
        if (!this.soContas && this.livres.length < Math.min(this.alvo - total, 100)) this.criar(Math.min(500, this.alvo - total));
        n = Math.min(n, this.livres.length);
        for (let i = 0; i < n; i++) this.entrar(this.livres.pop());
      } else {
        const saem = [...this.ativos.values(), ...this.abrindo.values()].sort((a, b) => !!a.sessao.conta - !!b.sessao.conta).slice(0, n);
        for (const r of saem) this.sair(r);
      }
      this.credito -= n;
    } else {
      this.credito = 0;
      // Rodizio: cada robo fica em media `rodizio` minutos e da lugar a outro, como publico de verdade.
      if (this.rodizio && this.ativos.size > 1 && !this.soContas) {
        this.troca = Math.min(this.troca + this.ativos.size / (this.rodizio * 60) * dt, 20);
        for (const r of this.ativos.values()) { if (this.troca < 1) break; if (!r.sessao.conta) { this.troca--; this.sair(r); } }
      }
    }

    const quem = this.falantes(), agito = agora < this.agitoAte;
    this.conversa.agito = agito; this.conversa.contexto = { canal: this.canal, views: this.viewsSite };
    for (const f of this.conversa.passo(quem, agito ? Math.max(this.msgs, Math.min(60, Math.max(2, quem.length / 3))) : this.msgs, agito ? 0 : this.filtro, dt)) {
      const r = this.nomes.get(f.nome); if (r) this.mandar(r, f);
    }
  }

  async criar(n) {
    if (this.criando || !n) return;
    this.criando = true; const p = this.p;
    try {
      const novos = Array.from({ length: n }, () => novoRobo(this.perfil));
      const s = await p.criarRobos(novos);
      if (this.p === p && !this.soContas) { this.livres.unshift(...s); for (const x of s) this.meus.add(x.nome); }
    } catch (e) { if (this.p === p) { this.erro = e.message; this.alvo = this.ativos.size; this.travado = true; } }
    finally { if (this.p === p) this.criando = false; }
  }

  entrar(sessao) {
    sessao.sorte ??= Math.random() * 100;
    const r = { sessao, saindo: false }; const p = this.p;
    this.abrindo.set(sessao.id, r);
    r.c = p.conectar(sessao, {
      abriu: () => {
        if (this.p !== p || r.saindo) return r.c.fechar();
        this.abrindo.delete(sessao.id); this.ativos.set(sessao.id, r); this.nomes.set(sessao.nome, r); this.falhas = 0;
      },
      recusada: (x) => { if (this.p === p) this.recusou(r, x); },
      fechou: () => {
        if (this.p !== p) return;
        this.ativos.delete(sessao.id); this.nomes.delete(sessao.nome); this.abrindo.delete(sessao.id); 
        // Contas conectadas entram primeiro; robos automaticos completam.
        if (!sessao.conta) { if (!this.soContas) this.livres.unshift(sessao); } else if (this.logadas.get(sessao.conta) === sessao) this.livres.push(sessao);
        if (r.saindo) return;
        this.quedas++; this.marcarLimite('conexões caindo');
        if (++this.falhas >= 50) { this.alvo = this.ativos.size; this.falhas = 0; this.travado = true; this.erro = 'Muitas conexões recusadas em sequência. Parei de colocar robôs.'; }
      },
    });
  }
  sair(r) { r.saindo = true; this.nomes.delete(r.sessao.nome); this.ativos.delete(r.sessao.id); this.abrindo.delete(r.sessao.id); r.c.fechar(); }

  mandar(r, f) {
    if (this.observador) {
      const k = r.sessao.nome + '\n' + f.texto;
      const fila = this.pend.get(k) || []; fila.push({ t: Date.now(), tipo: f.tipo }); this.pend.set(k, fila);
      this.enviadas++;
    }
    r.c.enviar(f.texto);
  }
  chegou({ nome, texto }) {
    const k = nome + '\n' + texto, fila = this.pend.get(k), agora = Date.now();
    this.log.push({ n: ++this.seq, nome, texto }); if (this.log.length > 60) this.log.shift();
    this.conversa.ouviu(nome, texto);
    if (!this.meus.has(nome)) { this.pessoas++; this.conversa.pessoaFalou(this.falantes(), nome, texto); }
    if (!fila) return; // pessoa de verdade, ou chegou apos 10s
    const m = fila.shift(); if (!fila.length) this.pend.delete(k);
    this.recebidas++; if (m.tipo === 'filtro') this.passaram++;
    this.lat.push({ t: agora, ms: agora - m.t });
  }
  falantes() { const a = Date.now(), v = []; let i = 0; for (const [n, r] of this.nomes) if (this.falam !== null && i++ >= this.falam) break; else if (!(r.sessao.mudoAte > a)) v.push(n); return v; }

  // Chat so para seguidores: o robo segue o canal e tenta a mesma mensagem de novo.
  recusou(r, { texto, motivo }) {
    const s = r.sessao, k = s.nome + '\n' + texto, fila = this.pend.get(k);
    const m = fila?.shift(); if (fila && !fila.length) this.pend.delete(k);
    if (motivo !== 'seguidores') { if (m?.tipo === 'filtro') this.barradas++; else this.bloqueadas++; return; }
    this.bloqueadas++; s.mudoAte = Date.now() + 30000;
    if (s.segue || s.seguindo || s.sorte >= this.pctSeguir) return; // ja segue (tempo minimo) ou nao quer seguir
    s.seguindo = true; const p = this.p;
    setTimeout(async () => {
      try {
        if (this.p !== p || r.saindo) return;
        await p.seguir(s); if (this.p !== p) return;
        s.segue = true; s.mudoAte = 0; this.seguiram++;
        setTimeout(() => { if (this.p === p && this.nomes.get(s.nome) === r) this.mandar(r, { texto, tipo: m?.tipo || 'normal' }); }, 1000);
      } catch (e) { if (this.p === p) this.erro = 'Um robô não conseguiu seguir: ' + e.message; }
      finally { s.seguindo = false; }
    }, 1000 + Math.random() * 3000);
  }
  marcarLimite(motivo) { if (!this.limite) this.limite = { robos: this.ativos.size, motivo }; }
  p95() {
    if (!this.lat.length) return null;
    const v = this.lat.map((x) => x.ms).sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.floor(v.length * .95))];
  }

  async medir() {
    const agora = Date.now(), p = this.p;
    this.lat = this.lat.filter((x) => agora - x.t < 10000);
    for (const [k, fila] of this.pend) {
      while (fila.length && agora - fila[0].t > PERDIDA) {
        if (fila.shift().tipo === 'filtro') this.barradas++;
        else { this.perdidas++; this.marcarLimite('mensagens perdidas'); }
      }
      if (!fila.length) this.pend.delete(k);
    }
    const p95 = this.p95();
    if (p95 > 1000) this.marcarLimite('chat com mais de 1 segundo de atraso');
    if (!this.consultando) {
      this.consultando = true;
      try { const s = await p.status(); if (this.p === p) { this.viewsSite = s.views; this.soSeguidores = !!s.soSeguidores; this.aoVivo = typeof s.aoVivo === 'boolean' ? s.aoVivo : null; if (this.erroStatus && this.erro === this.erroStatus) this.erro = ''; this.erroStatus = ''; } }
      catch (e) { if (this.p === p) { this.viewsSite = null; this.erro = this.erroStatus = e.message; if (/ambiente de teste|recusou/.test(e.message)) { this.alvo = 0; this.travado = true; } } }
      finally { this.consultando = false; }
    }
    if (this.p !== p) return;
    this.serie.push({ real: this.esperado(), site: this.viewsSite, p95 });
    if (this.serie.length > 180) this.serie.shift();
  }
  esperado() { return this.base + this.ativos.size + (this.observador ? 1 : 0); }

  parar() {
    clearInterval(this.relogio); clearInterval(this.lento);
    for (const r of [...this.ativos.values(), ...this.abrindo.values()]) this.sair(r);
    const o = this.observador; this.observador = null; o?.fechar();
    this.p = null; this.alvo = 0; this.criando = false; this.livres = []; this.pend.clear();
    this.contas.devolver?.();
  }
  async limpar() { this.exigir(); const p = this.p; this.parar(); return p.apagarRobos(); }

  estado() {
    return {
      contas: this.p ? this.contas.de(this.p.base).map(({ email, nome, emprestada }) => { const s = this.logadas.get(email); return { email: emprestada ? '' : email, nome, emprestada, situacao: s ? (this.ativos.has(s.id) ? 'na live' : 'pronta') : this.errosConta.get(email) || 'entrando' }; }) : [],
      ligado: !!this.p, canal: this.canal, alvo: this.alvo, robos: this.ativos.size, abrindo: this.abrindo.size, falando: Math.min(this.falam ?? this.ativos.size, this.ativos.size),
      esperado: this.esperado(), viewsSite: this.viewsSite, enviadas: this.enviadas, recebidas: this.recebidas,
      perdidas: this.perdidas, barradas: this.barradas, passaram: this.passaram, quedas: this.quedas,
      p95: this.p95(), limite: this.limite, erro: this.erro || (this.conversa.usarIA ? this.ia.erro : ''), pessoas: this.pessoas, seguiram: this.seguiram, bloqueadas: this.bloqueadas, soSeguidores: this.soSeguidores, aoVivo: this.aoVivo, agora: this.conversa.agora, agito: Math.max(0, Math.ceil((this.agitoAte - Date.now()) / 1000)), nomes: this.p ? this.falantes().slice(0, 50) : [],
      ia: this.conversa.usarIA ? { chamadas: this.ia.chamadas, gasto: this.ia.gasto, provedor: this.ia.provedor(), viuTela: this.ia.viuTela } : null, serie: this.serie, log: this.log,
    };
  }
}
