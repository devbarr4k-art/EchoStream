// UNICO arquivo que conhece a plataforma. Se o chat de voces usar outro
// formato (Socket.IO, Supabase Realtime...), adapte somente aqui.
import WebSocket from 'ws';
import { conferirHost, pedir, procurar } from './rede.js';

export class Plataforma {
  constructor({ url, chave, canal, fechado = false }) {
    const u = new URL(url); this.fechado = fechado; // fechado = plataforma de cliente: so https e endereco publico
    if (!/^https?:$/.test(u.protocol)) throw new Error('Use um endereço http ou https.');
    if (fechado && u.protocol !== 'https:') throw new Error('O endereço da plataforma precisa ser https.');
    this.base = u.origin + u.pathname.replace(/\/$/, '');
    this.chave = chave;
    this.canal = canal;
  }

  async #api(metodo, caminho, corpo) {
    let r;
    try { r = await pedir(this.base + '/api/sim' + caminho, { metodo, cabecalhos: { 'x-sim-key': this.chave, 'content-type': 'application/json' }, corpo: corpo && JSON.stringify(corpo), fechado: this.fechado }); }
    catch (e) { throw new Error(e.code === 'INTERNO' ? 'Use o endereço público da plataforma.' : 'A plataforma não respondeu nesse endereço.'); }
    const json = () => JSON.parse(r.dados.toString('utf8'));
    if (r.status === 401 || r.status === 403) throw new Error('A plataforma recusou a chave de teste.');
    if (r.status === 404) throw new Error('A plataforma não tem a porta de teste (/api/sim). Veja INTEGRAR.md.');
    if (r.status === 422) { let j = {}; try { j = json() || {}; } catch {} throw new Error(String(j.erro || 'A plataforma recusou os dados.').slice(0, 200)); }
    if (r.status < 200 || r.status > 299) throw new Error(`A plataforma respondeu com erro ${r.status}.`);
    try { return json(); } catch { throw new Error('A resposta de /api/sim não é JSON.'); }
  }

  // Trava: so aceita uma plataforma que se declare ambiente de teste.
  async status() {
    const s = await this.#api('GET', '/status?canal=' + encodeURIComponent(this.canal));
    if (s.ambiente !== 'teste') throw new Error('Essa plataforma não está marcada como ambiente de teste.');
    if (!Number.isFinite(s.views)) throw new Error('A porta de teste não informou o número de views.');
    return s;
  }
  // O chat precisa ficar no mesmo endereco da plataforma (ou abaixo dele): a chave dela nao abre o chat de outro site.
  #chat(s) {
    if (!this.fechado) return s;
    let u; try { u = new URL(s?.wsUrl); } catch {} const casa = new URL(this.base).hostname;
    if (!u || u.protocol !== 'wss:' || (u.hostname !== casa && !u.hostname.endsWith('.' + casa))) throw new Error(`O chat precisa usar wss e ficar em ${casa} ou em um subdomínio dele.`);
    return s;
  }
  // Devolve [{ id, nome, wsUrl }], com o token de cada robo ja na wsUrl.
  async criarRobos(robos) { const { sessoes } = await this.#api('POST', '/robos', { canal: this.canal, robos }); if (!Array.isArray(sessoes)) throw new Error('A plataforma não devolveu as sessões dos robôs.'); return sessoes.slice(0, robos.length).map((s) => this.#chat(s)); }
  // O robo segue o canal (a plataforma usa a mesma funcao do botao Seguir).
  async seguir(sessao) { return this.#api('POST', '/seguir', { canal: this.canal, id: sessao.id }); }
  // Contas com e-mail e senha da propria plataforma. Devolvem { id, nome, wsUrl }.
  #seguro() { const u = new URL(this.base); if (u.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('Para enviar senhas, o endereço da plataforma precisa ser https.'); }
  async entrar({ email, senha }) { this.#seguro(); return this.#chat(await this.#api('POST', '/entrar', { canal: this.canal, email, senha })); }
  async criarConta({ nome, email, senha }) { this.#seguro(); return this.#chat(await this.#api('POST', '/criar-conta', { canal: this.canal, nome, email, senha })); }
  // Um robo assiste a um clipe ou video gravado. alvo = codigo ou link.
  async assistir(sessao, tipo, alvo) { return this.#api('POST', '/assistir', { canal: this.canal, id: sessao.id, tipo, alvo }); }
  // Enquete aberta no canal: { id, pergunta, opcoes: [{ id, texto, votos }] } ou null.
  async enquete() { return (await this.#api('GET', '/enquete?canal=' + encodeURIComponent(this.canal))).enquete || null; }
  async votar(sessao, enquete, opcao) { return this.#api('POST', '/votar', { canal: this.canal, id: sessao.id, enquete, opcao }); }
  // Acoes que nem toda plataforma tem: comentario, reacao, inscricao, doacao, clipar, denuncia.
  async acao(sessao, tipo, { alvo, texto, valor }) { return this.#api('POST', '/acao', { canal: this.canal, id: sessao.id, tipo, alvo, texto, valor }); }
  // Foto da tela da live, se a plataforma oferecer. null = nao tem.
  async imagem() {
    const r = await pedir(this.base + '/api/sim/imagem?canal=' + encodeURIComponent(this.canal), { cabecalhos: { 'x-sim-key': this.chave }, tempo: 6000, maximo: 3e6, fechado: this.fechado });
    const tipo = r.tipo.split(';')[0];
    return r.status === 200 && r.dados.length && ['image/jpeg', 'image/png', 'image/webp'].includes(tipo) ? { tipo, dados: r.dados.toString('base64') } : null;
  }
  async apagarRobos() { return this.#api('DELETE', '/robos?canal=' + encodeURIComponent(this.canal)); }

  // Abre um espectador. Eventos: abriu, fechou, mensagem({ nome, texto }),
  // recusada({ texto, motivo }): o chat nao aceitou a mensagem deste robo.
  conectar(sessao, { abriu, fechou, mensagem, recusada }) {
    if (this.fechado) conferirHost(new URL(sessao.wsUrl).hostname);
    const ws = new WebSocket(sessao.wsUrl, { handshakeTimeout: 15000, perMessageDeflate: false, maxPayload: 262144, ...(this.fechado && { lookup: procurar }) });
    ws.on('open', abriu);
    ws.on('close', fechou);
    ws.on('error', () => {}); // 'close' vem em seguida
    if (mensagem) ws.on('message', (d) => {
      let m; try { m = JSON.parse(d); } catch { return; }
      if (m.tipo === 'chat') mensagem({ nome: m.nome, texto: m.texto });
    });
    // Com milhares de robos, so abre as mensagens que interessam a cada um.
    if (recusada) ws.on('message', (d) => {
      if (!d.includes('"recusada"')) return;
      let m; try { m = JSON.parse(d); } catch { return; }
      if (m.tipo === 'recusada') recusada({ texto: m.texto, motivo: m.motivo });
    });
    return {
      enviar: (texto) => { if (ws.readyState === 1) ws.send(JSON.stringify({ tipo: 'chat', texto })); },
      fechar: () => ws.close(),
    };
  }
}
