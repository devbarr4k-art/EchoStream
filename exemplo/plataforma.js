// Mini plataforma de lives para experimentar o simulador e servir de modelo
// da "porta de teste" (/api/sim). Tudo fica em memoria.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';

const PORTA = Number(process.env.PORTA_EXEMPLO || 4871), CHAVE = process.env.SIM_KEY || 'chave-de-teste';
const robos = new Map(); // token -> usuario marcado como teste
const salas = new Map(); // canal -> conexoes
const seguidores = new Map(), soSeguidores = new Set(); // canal -> ids | canais com o modo ligado
const fora = new Set(); // canais com a live encerrada
const extras = new Map(); // clipes, enquete e acoes de cada canal
const novoExtra = () => ({ videos: { 'clipe:clipe1': new Map(), 'vod:video1': new Map() }, acoes: {}, enq: { id: 'enq1', pergunta: 'Qual jogo agora?', opcoes: [{ id: 'cs2', texto: 'CS2' }, { id: 'valorant', texto: 'Valorant' }, { id: 'conversa', texto: 'Só conversa' }], votos: new Map() } });
const ext = (c) => extras.get(c) || extras.set(c, novoExtra()).get(c);
const enquete = ({ enq }) => ({ id: enq.id, pergunta: enq.pergunta, opcoes: enq.opcoes.map((o) => ({ ...o, votos: [...enq.votos.values()].filter((v) => v === o.id).length })) });
const segue = (c) => seguidores.get(c) || seguidores.set(c, new Set()).get(c);
const contas = new Map(); // e-mail -> conta criada com e-mail e senha
const sala = (c) => salas.get(c) || salas.set(c, new Set()).get(c);
const PROIBIDO = /merda|foder|porra|\.example|(.)\1{14,}/i; // de proposito deixa passar alguns

const pagina = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Live de exemplo</title>
<style>*{box-sizing:border-box}body{margin:0;background:#101314;color:#eef2f0;font:15px system-ui;display:grid;grid-template-columns:1fr 340px;height:100vh}main{padding:24px}.v{aspect-ratio:16/9;background:#1c2223;border-radius:8px;display:grid;place-items:center;color:#9fb0ab}aside{border-left:1px solid #2b3334;display:flex;flex-direction:column;min-height:0}#c{flex:1;overflow:auto;padding:12px;overflow-wrap:anywhere}#c p{margin:0 0 7px}form{padding:12px}input{width:100%;padding:10px;background:#1c2223;border:1px solid #3a4546;color:inherit;border-radius:6px}@media(max-width:700px){body{grid-template-columns:1fr;grid-template-rows:auto 1fr}main{padding:12px}}</style>
<main><div class="v">Vídeo da live</div><h1>Live de exemplo</h1><p><b id="n">0</b> assistindo agora, <b id="sg">0</b> seguidores</p><p><button id="bs">Seguir</button> <label><input id="md" type="checkbox" style="width:auto"> Só seguidores falam no chat (opção do streamer)</label></p><p><label><input id="av" type="checkbox" style="width:auto" checked> Live no ar (opção do streamer)</label></p><p id="xt"></p></main><aside><div id="c"></div><form><input aria-label="Mensagem" placeholder="Fale no chat" maxlength="300"></form></aside>
<script>const w=new WebSocket(location.origin.replace('http','ws')+location.pathname+'chat'+(location.search||'?canal=teste')),c=document.getElementById('c');w.onmessage=e=>{const m=JSON.parse(e.data);if(m.tipo==='recusada'){const p=document.createElement('p');p.textContent='Só seguidores podem falar. Siga o canal.';p.style.color='#f4b860';c.append(p)}if(m.tipo==='views'){document.getElementById('sg').textContent=m.seguidores;document.getElementById('md').checked=m.modo;document.getElementById('av').checked=m.aoVivo;document.getElementById('xt').textContent=m.extra}if(m.tipo==='views')document.getElementById('n').textContent=m.views.toLocaleString('pt-BR');if(m.tipo==='chat'){const p=document.createElement('p'),b=document.createElement('b');b.textContent=m.nome;b.style.color=m.cor;p.append(b,': '+m.texto);c.append(p);while(c.children.length>150)c.firstChild.remove();c.scrollTop=c.scrollHeight}};document.getElementById('bs').onclick=e=>{w.send(JSON.stringify({tipo:'seguir'}));e.target.textContent='Seguindo';e.target.disabled=true};document.getElementById('md').onchange=e=>w.send(JSON.stringify({tipo:'modo',ligado:e.target.checked}));document.getElementById('av').onchange=e=>w.send(JSON.stringify({tipo:'live',ligada:e.target.checked}));document.querySelector('form').onsubmit=e=>{e.preventDefault();const i=e.target[0];if(i.value.trim())w.send(JSON.stringify({tipo:'chat',texto:i.value}));i.value=''}</script></html>`;

const srv = http.createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x');
  const json = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (u.pathname === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(pagina); }
  if (!u.pathname.startsWith('/api/sim/')) return json(404, {});
  if (q.headers['x-sim-key'] !== CHAVE) return json(401, {});
  if (q.method === 'GET' && u.pathname === '/api/sim/status') return json(200, { ambiente: 'teste', views: sala(u.searchParams.get('canal')).size, soSeguidores: soSeguidores.has(u.searchParams.get('canal')), aoVivo: !fora.has(u.searchParams.get('canal')) });
  if (q.method === 'POST' && ['/api/sim/entrar', '/api/sim/criar-conta'].includes(u.pathname)) {
    try {
      let t = ''; for await (const c of q) t += c; const b = JSON.parse(t), qual = b.canal + '|' + b.email; let c = contas.get(qual);
      if (u.pathname.endsWith('criar-conta')) {
        if (c) return json(422, { erro: 'Esse e-mail já tem conta.' });
        if ([...contas].some(([k, x]) => k.startsWith(b.canal + '|') && x.nome === b.nome)) return json(422, { erro: 'Esse nome de usuário já existe.' });
        contas.set(qual, c = { id: randomUUID(), nome: b.nome, cor: '#ffd166', senha: b.senha }); // plataforma real: senha com hash
      } else if (!c || c.senha !== b.senha) return json(422, { erro: 'E-mail ou senha incorretos.' });
      const token = randomUUID(); robos.set(token, { id: c.id, nome: c.nome, cor: c.cor, conta: true });
      return json(200, { id: c.id, nome: c.nome, wsUrl: `ws://localhost:${PORTA}/chat?canal=${encodeURIComponent(b.canal)}&token=${token}` });
    } catch { return json(400, {}); }
  }
  if (q.method === 'GET' && u.pathname === '/api/sim/enquete') return json(200, { enquete: enquete(ext(u.searchParams.get('canal'))) });
  if (q.method === 'POST' && ['/api/sim/assistir', '/api/sim/votar', '/api/sim/acao'].includes(u.pathname)) {
    try {
      let t = ''; for await (const c of q) t += c; const b = JSON.parse(t);
      if (![...robos.values()].some((x) => x.id === b.id)) return json(400, {});
      const { videos, enq, acoes } = ext(b.canal);
      if (u.pathname.endsWith('acao')) {
        if (!['comentario', 'reacao', 'inscricao', 'doacao', 'clipar', 'denuncia'].includes(b.tipo)) return json(422, { erro: 'Essa ação não existe aqui.' });
        acoes[b.tipo] = (acoes[b.tipo] || 0) + 1; return json(200, { ok: true });
      }
      if (u.pathname.endsWith('votar')) {
        if (b.enquete !== enq.id || !enq.opcoes.some((o) => o.id === b.opcao)) return json(422, { erro: 'Essa enquete já fechou.' });
        if (enq.votos.has(b.id)) return json(422, { erro: 'Esse usuário já votou.' });
        enq.votos.set(b.id, b.opcao);
      } else {
        const v = videos[`${b.tipo}:${String(b.alvo).split('/').pop()}`]; if (!v) return json(422, { erro: b.tipo === 'clipe' ? 'Clipe não encontrado.' : 'Vídeo não encontrado.' });
        v.set(b.id, 1);
      }
      return json(200, { ok: true });
    } catch { return json(400, {}); }
  }
  if (q.method === 'POST' && u.pathname === '/api/sim/seguir') {
    try {
      let t = ''; for await (const c of q) t += c; const b = JSON.parse(t);
      if (![...robos.values()].some((x) => x.id === b.id)) return json(400, {});
      segue(b.canal).add(b.id); return json(200, { ok: true });
    } catch { return json(400, {}); }
  }
  if (u.pathname !== '/api/sim/robos') return json(404, {});
  if (q.method === 'DELETE') {
    const canal = u.searchParams.get('canal'), autos = [...robos].filter(([, r]) => r.teste && (!canal || r.canal === canal)), apagados = autos.length; // contas com e-mail ficam
    for (const [k, r] of autos) { robos.delete(k); for (const s of [...seguidores.values(), ...[...extras.values()].flatMap((x) => [...Object.values(x.videos), x.enq.votos])]) s.delete(r.id); }
    for (const s of salas.values()) for (const ws of s) if (ws.usuario.teste && (!canal || ws.usuario.canal === canal)) ws.close();
    return json(200, { apagados });
  }
  if (q.method !== 'POST') return json(405, {});
  try {
    let t = ''; for await (const c of q) t += c;
    const b = JSON.parse(t);
    json(200, { sessoes: b.robos.map((x) => {
      const token = randomUUID(); robos.set(token, { ...x, canal: b.canal, teste: true });
      return { id: x.id, nome: x.nome, wsUrl: `ws://localhost:${PORTA}/chat?canal=${encodeURIComponent(b.canal)}&token=${token}` };
    }) });
  } catch { json(400, {}); }
});

const wss = new WebSocketServer({ server: srv, path: '/chat', maxPayload: 4096 });
const enviar = (canal, o) => { const t = JSON.stringify(o); for (const ws of sala(canal)) if (ws.readyState === 1) ws.send(t); };
wss.on('connection', (ws, q) => {
  const u = new URL(q.url, 'http://x'), canal = u.searchParams.get('canal'), token = u.searchParams.get('token');
  const eu = token ? robos.get(token) : { id: randomUUID(), nome: 'visitante' + Math.floor(Math.random() * 999), cor: '#fff' };
  if (!eu) return ws.close();
  ws.usuario = eu; sala(canal).add(ws);
  ws.on('error', () => {});
  ws.on('close', () => sala(canal).delete(ws));
  ws.on('message', (d) => {
    let m; try { m = JSON.parse(d); } catch { return; }
    if (m.tipo === 'seguir' && !eu.teste) { segue(canal).add(eu.id); return; }
    // No exemplo qualquer visitante liga o modo. Na plataforma real, so o streamer.
    if (m.tipo === 'modo' && !eu.teste) { m.ligado ? soSeguidores.add(canal) : soSeguidores.delete(canal); return; }
    if (m.tipo === 'live' && !eu.teste) { m.ligada ? fora.delete(canal) : fora.add(canal); return; }
    if (m.tipo === 'chat' && soSeguidores.has(canal) && !segue(canal).has(eu.id)) return ws.send(JSON.stringify({ tipo: 'recusada', motivo: 'seguidores', texto: m.texto }));
    if (m.tipo !== 'chat' || typeof m.texto !== 'string' || !m.texto.trim() || PROIBIDO.test(m.texto)) return;
    enviar(canal, { tipo: 'chat', nome: eu.nome, cor: eu.cor, texto: m.texto.slice(0, 300) });
  });
});
const ROTULO = { comentario: 'Comentários', reacao: 'Reações', inscricao: 'Inscrições', doacao: 'Doações', clipar: 'Clipes criados', denuncia: 'Denúncias' };
const resumoExtra = (c) => { const x = ext(c), e = enquete(x); return `clipe1: ${x.videos['clipe:clipe1'].size} views. video1: ${x.videos['vod:video1'].size} views. Enquete "${e.pergunta}" ${e.opcoes.map((o) => `${o.texto}: ${o.votos}`).join(', ')}.${Object.entries(x.acoes).map(([k, n]) => ` ${ROTULO[k]}: ${n}.`).join('')}`; };
setInterval(() => { for (const [c, s] of salas) enviar(c, { tipo: 'views', views: s.size, seguidores: segue(c).size, modo: soSeguidores.has(c), aoVivo: !fora.has(c), extra: resumoExtra(c) }); }, 1000);
srv.on('error', (e) => { console.error('Plataforma de exemplo não abriu:', e.message); process.exit(1); });
srv.listen(PORTA, '127.0.0.1', () => { console.log(`Live de exemplo em http://localhost:${PORTA}`); process.send?.('pronta'); });
process.on('disconnect', () => process.exit(0));
