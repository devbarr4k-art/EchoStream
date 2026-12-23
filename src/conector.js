// UNICO arquivo que conhece a plataforma. Se o chat de voces usar outro
// formato (Socket.IO, Supabase Realtime...), adapte somente aqui.
import WebSocket from 'ws';

export class Plataforma {
  constructor({ url, chave, canal }) {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) throw new Error('Use um endereço http ou https.');
    this.base = u.origin + u.pathname.replace(/\/$/, '');
    this.chave = chave;
    this.canal = canal;
  }

  async #api(metodo, caminho, corpo) {
    let r;
    try {
      r = await fetch(this.base + '/api/sim' + caminho, {
        method: metodo,
        headers: { 'x-sim-key': this.chave, 'content-type': 'application/json' },
        body: corpo && JSON.stringify(corpo),
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
    } catch { throw new Error('A plataforma não respondeu nesse endereço.'); }
    if (r.status === 401 || r.status === 403) throw new Error('A plataforma recusou a chave de teste.');
    if (r.status === 404) throw new Error('A plataforma não tem a porta de teste (/api/sim). Veja INTEGRAR.md.');
    if (r.status === 422) { const j = await r.json().catch(() => ({})); throw new Error(String(j.erro || 'A plataforma recusou os dados.').slice(0, 200)); }
    if (!r.ok) throw new Error(`A plataforma respondeu com erro ${r.status}.`);
    try { return await r.json(); } catch { throw new Error('A resposta de /api/sim não é JSON.'); }
  }

  // Trava: so aceita uma plataforma que se declare ambiente de teste.
  async status() {
    const s = await this.#api('GET', '/status?canal=' + encodeURIComponent(this.canal));
    if (s.ambiente !== 'teste') throw new Error('Essa plataforma não está marcada como ambiente de teste.');
    if (!Number.isFinite(s.views)) throw new Error('A porta de teste não informou o número de views.');
    return s;
  }
  // Devolve [{ id, nome, wsUrl }], com o token de cada robo ja na wsUrl.
  async criarRobos(robos) { return (await this.#api('POST', '/robos', { canal: this.canal, robos })).sessoes; }
  // O robo segue o canal (a plataforma usa a mesma funcao do botao Seguir).
  async seguir(sessao) { return this.#api('POST', '/seguir', { canal: this.canal, id: sessao.id }); }
  // Contas com e-mail e senha da propria plataforma. Devolvem { id, nome, wsUrl }.
  #seguro() { const u = new URL(this.base); if (u.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) throw new Error('Para enviar senhas, o endereço da plataforma precisa ser https.'); }
  async entrar({ email, senha }) { this.#seguro(); return this.#api('POST', '/entrar', { canal: this.canal, email, senha }); }
  async criarConta({ nome, email, senha }) { this.#seguro(); return this.#api('POST', '/criar-conta', { canal: this.canal, nome, email, senha }); }
  // Um robo assiste a um clipe ou video gravado. alvo = codigo ou link.
  async assistir(sessao, tipo, alvo) { return this.#api('POST', '/assistir', { canal: this.canal, id: sessao.id, tipo, alvo }); }
  // Enquete aberta no canal: { id, pergunta, opcoes: [{ id, texto, votos }] } ou null.
  async enquete() { return (await this.#api('GET', '/enquete?canal=' + encodeURIComponent(this.canal))).enquete || null; }
  async votar(sessao, enquete, opcao) { return this.#api('POST', '/votar', { canal: this.canal, id: sessao.id, enquete, opcao }); }
  // Foto da tela da live, se a plataforma oferecer. null = nao tem.
  async imagem() {
    const r = await fetch(this.base + '/api/sim/imagem?canal=' + encodeURIComponent(this.canal), { headers: { 'x-sim-key': this.chave }, redirect: 'error', signal: AbortSignal.timeout(6000) });
    const tipo = (r.headers.get('content-type') || '').split(';')[0];
    if (!r.ok || !['image/jpeg', 'image/png', 'image/webp'].includes(tipo) || Number(r.headers.get('content-length')) > 3e6) { await r.body?.cancel(); return null; }
    const b = Buffer.from(await r.arrayBuffer()); return b.length && b.length <= 3e6 ? { tipo, dados: b.toString('base64') } : null;
  }
  async apagarRobos() { return this.#api('DELETE', '/robos'); }

  // Abre um espectador. Eventos: abriu, fechou, mensagem({ nome, texto }),
  // recusada({ texto, motivo }): o chat nao aceitou a mensagem deste robo.
  conectar(sessao, { abriu, fechou, mensagem, recusada }) {
    const ws = new WebSocket(sessao.wsUrl, { handshakeTimeout: 15000, perMessageDeflate: false });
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
