import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {} // opcional
const { Acesso, Aviso, igual } = await import('./acesso.js');
const { Motor } = await import('./motor.js');
const { Contas } = await import('./contas.js');
const { Pedidos } = await import('./pedidos.js');

const PORTA = Number(process.env.PORT || process.env.PORTA || 4870), HOST = process.env.HOST || '127.0.0.1';
const SENHA = process.env.SENHA_PAINEL || '', LOCAL = ['127.0.0.1', 'localhost'].includes(HOST);
if (!LOCAL && SENHA.length < 12) { console.error('Para abrir na web, defina SENHA_PAINEL com pelo menos 12 caracteres.'); process.exit(1); }
if (!LOCAL && process.env.URL_PUBLICA && !process.env.URL_PUBLICA.startsWith('https://')) { console.error('URL_PUBLICA precisa começar com https://.'); process.exit(1); }
if (SENHA && SENHA.length < 12) { console.error('SENHA_PAINEL precisa de pelo menos 12 caracteres.'); process.exit(1); }
const PORTA_EX = Number(process.env.PORTA_EXEMPLO || 4871), CHAVE_EX = randomBytes(24).toString('hex');
const pasta = process.env.PASTA_DADOS || fileURLToPath(new URL('../dados/', import.meta.url));

const motor = new Motor(undefined, new Contas(pasta + '/contas.json'));
const pedidos = new Pedidos(motor, pasta);
const exemplo = fork(fileURLToPath(new URL('../exemplo/plataforma.js', import.meta.url)), { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', PORTA_EXEMPLO: String(PORTA_EX), SIM_KEY: CHAVE_EX } });
exemplo.on('error', (e) => console.error('Live de exemplo:', e.message));
const URL_EX = `http://localhost:${PORTA_EX}`;

const acoes = {
  '/ligar': (b) => pedidos.ligar(b.exemplo ? { url: URL_EX, canal: 'teste', chave: CHAVE_EX } : b),
  '/desligar': () => pedidos.desligar(),
  '/pedido/criar': (b) => { if (!motor.p && pedidos.plataforma?.url === URL_EX) pedidos.plataforma.chave = CHAVE_EX; return pedidos.criar(b); },
  '/pedido/parar-tudo': () => pedidos.pararTudo(),
  '/enquete': () => pedidos.lerEnquete(),
  '/deck': (b) => pedidos.chaveDeck(!!b.nova),
  '/deck/acao': (b) => pedidos.botao(String(b.acao || ''), new URLSearchParams(Object.entries(b.q || {}).map(([k, v]) => [k, String(v)]))),
  '/pessoa/liberar': (b) => acesso.liberar(b),
  '/pessoa/tirar': (b) => acesso.tirar(b),
  '/kit': (b) => pedidos.kit(b.qual),
  '/pedido/parar': (b) => pedidos.parar(b.id),
  '/pedido/mudar': (b) => pedidos.mudar(b),
  '/agitar': (b) => motor.agitar(b.segundos),
  '/falar': (b) => motor.falarComo(b.nome, b.texto),
  '/rolando': (b) => motor.rolando(b.texto),
  '/gemini': (b) => pedidos.chaveGemini(b.chave),
  '/ajustes': (b) => pedidos.salvarAjustes(b),
  '/evento': (b) => motor.evento(b.qual),
  '/conta/criar': (b) => motor.conta(b, true),
  '/conta/conectar': (b) => motor.conta(b, false),
  '/conta/esquecer': (b) => motor.esquecer(b.email),
  '/limpar': () => pedidos.limpar(),
  '/zerar': () => motor.zerarNumeros(),
};

// --- Entrada: senha da equipe, Google ou Twitch.
const WEB = !LOCAL || process.env.PROXY === '1';
const acesso = new Acesso({ pasta, base: process.env.URL_PUBLICA || `http://localhost:${PORTA}` });
const HTTPS = acesso.base.startsWith('https:') || WEB, SEGURO = HTTPS ? '; Secure' : '';
const biscoito = (q, n) => new RegExp(`(?:^|;\\s*)${n}=([\\w.-]{1,200})`).exec(q.headers.cookie || '')?.[1];
const quem = (q) => (SENHA ? acesso.sessao(biscoito(q, 'sim')) : { tipo: 'local' });
const abrir = (p) => `sim=${acesso.abrir(p)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 86400}${SEGURO}`;
// Atras do proxy, o ultimo endereco e o que o proprio proxy anotou.
const ip = (q) => (process.env.PROXY === '1' && String(q.headers['x-forwarded-for'] || '').split(',').pop().trim()) || q.socket.remoteAddress;
function origemOk(q) {
  const h = q.headers.host;
  if (!SENHA && ![`localhost:${PORTA}`, `127.0.0.1:${PORTA}`].includes(h)) return false; // sem senha, so este computador
  if (!q.headers.origin) return true;
  try { return new URL(q.headers.origin).host === h; } catch { return false; }
}

// De onde cada coisa pode carregar. Nenhum script escrito dentro da pagina roda.
const csp = (extra = '') => ["default-src 'self'", `script-src 'self'${extra} https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/`, "script-src-attr 'none'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data:",
  "connect-src 'self' https://www.google.com/recaptcha/", 'frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/', "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"].join('; ');
const SEG = { 'content-security-policy': csp(), 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'cross-origin-opener-policy': 'same-origin', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...(HTTPS && { 'strict-transport-security': 'max-age=63072000; includeSubDomains' }) };
const TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml' };
const PAGINAS = { '/': 'index.html', '/painel': 'painel.html' };
for (const a of ['home.js', 'painel.js', 'marca.js', 'marca.css', 'icone.svg']) PAGINAS['/' + a] = a;

const srv = http.createServer(async (q, r) => {
  const json = (c, o, h) => { r.writeHead(c, { ...SEG, 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
  const ir = (para, h) => { r.writeHead(302, { ...SEG, location: para, ...h }); r.end(); };
  try {
    const [cam, busca = ''] = q.url.split('?', 2), get = q.method === 'GET', post = q.method === 'POST';
    if (cam === '/saude') return json(200, { ok: true });
    if (!origemOk(q)) return json(403, { erro: 'Acesso negado.' });
    if (get && Object.hasOwn(PAGINAS, cam)) {
      const arq = PAGINAS[cam], corpo = await readFile(new URL('../public/' + arq, import.meta.url));
      r.writeHead(200, { ...SEG, 'content-type': TIPO[arq.split('.').pop()] }); return r.end(corpo);
    }
    const bt = get && /^\/botao\/([a-f0-9]{48})\/([a-z]+)$/.exec(cam);
    if (bt) {
      acesso.limitar('botao:' + ip(q), 60, 60);
      if (!igual(bt[1], pedidos.chaveDeck())) { acesso.limitar('botao-errado:' + ip(q), 20, 600); return json(404, { erro: 'Não encontrado.' }); }
      return json(200, { ok: true, mensagem: await pedidos.botao(bt[2], new URLSearchParams(busca)) });
    }
    if (get && cam === '/entrada') return json(200, { google: !!acesso.chaves('google'), twitch: !!acesso.chaves('twitch'), captcha: acesso.confiavel(biscoito(q, 'humano')) ? null : acesso.captcha() });
    const rede = SENHA && get && /^\/entrar\/(google|twitch)(\/volta)?$/.exec(cam);
    if (rede) {
      const [, tipo, volta] = rede; acesso.limitar('rede:' + ip(q), 40, 600);
      if (!volta) {
        if (q.headers.host !== new URL(acesso.base).host) return ir(acesso.base + cam); // o login precisa voltar para o mesmo endereco
        const ida = acesso.ida(tipo); if (!ida) return ir('/painel?erro=' + tipo);
        return ir(ida.url, { 'set-cookie': `volta=${ida.estado}; HttpOnly; SameSite=Lax; Path=/entrar; Max-Age=600${SEGURO}` });
      }
      const { pessoa, erro } = await acesso.chegada(tipo, new URLSearchParams(busca), biscoito(q, 'volta')), limpa = `volta=; HttpOnly; SameSite=Lax; Path=/entrar; Max-Age=0${SEGURO}`;
      return pessoa ? ir('/painel', { 'set-cookie': [abrir(pessoa), limpa] }) : ir('/painel?erro=' + erro, { 'set-cookie': limpa });
    }
    if (post && !/^application\/json/.test(q.headers['content-type'] || '')) return json(415, { erro: 'Formato inválido.' });
    const corpo = async () => {
      let t = ''; for await (const c of q) { t += c; if (t.length > 100000) throw new Aviso('Pedido grande demais.', 413); }
      const o = t ? JSON.parse(t) : {}; return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    };
    if (post && cam === '/entrar') {
      const b = await corpo(); let cartao;
      acesso.limitar('entrar:' + ip(q), 8, 600, 'Muitas tentativas. Espere 10 minutos.');
      if (!acesso.confiavel(biscoito(q, 'humano'))) cartao = `humano=${await acesso.humano(b.captcha)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${SEGURO}`;
      const certa = SENHA && igual(b.senha || '', SENHA); if (certa) acesso.perdoar('entrar:' + ip(q));
      return json(certa ? 200 : 422, certa ? { ok: true } : { erro: 'Senha incorreta.' }, { 'set-cookie': [certa && abrir({ tipo: 'senha' }), cartao].filter(Boolean) });
    }
    const eu = quem(q); if (!eu) return json(401, { erro: 'Entre para continuar.' });
    if (post && cam === '/sair') { acesso.fechar(biscoito(q, 'sim')); return json(200, {}, { 'set-cookie': `sim=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${SEGURO}` }); }
    if (get && cam === '/exemplo/') {
      const x = await fetch(URL_EX + '/'); r.writeHead(x.status, { ...SEG, 'content-security-policy': csp(" 'unsafe-inline'"), 'content-type': TIPO.html }); return r.end(await x.text());
    }
    if (get && cam === '/estado') { const s = pedidos.estado(); if (s.plataforma?.url === URL_EX) s.plataforma = { exemplo: true, canal: s.plataforma.canal }; return json(200, { ...s, comSenha: !!SENHA, eu: { tipo: eu.tipo, valor: eu.valor }, pessoas: acesso.pessoas.map(({ tipo, valor, id }) => ({ tipo, valor, entrou: !!id })) }); }
    const acao = post && Object.hasOwn(acoes, cam) && acoes[cam];
    if (!acao) return json(404, { erro: 'Não encontrado.' });
    acesso.limitar('acao:' + ip(q), 240, 60);
    json(200, { ok: true, extra: await acao(await corpo()) });
  } catch (e) {
    if (r.headersSent) return;
    if (e instanceof SyntaxError) return json(400, { erro: 'Dados inválidos.' });
    if (e instanceof Aviso || (e.constructor === Error && !e.code)) return json(e.status || 400, { erro: e.message }); // mensagens escritas por nos
    console.error(e); json(500, { erro: 'Algo deu errado aqui. Tente de novo.' });
  }
});
// Chat da live de exemplo, para abrir tambem pelo celular.
srv.on('upgrade', (q, s, cab) => {
  s.on('error', () => {});
  if (q.url !== '/exemplo/chat?canal=teste' || !q.headers.origin || !origemOk(q) || !quem(q)) return s.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const d = net.connect(PORTA_EX, '127.0.0.1', () => {
    d.write(`GET /chat?canal=teste HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${q.headers['sec-websocket-key']}\r\n\r\n`);
    d.write(cab); s.pipe(d).pipe(s);
  });
  d.on('error', () => s.destroy()); s.on('close', () => d.destroy()); d.on('close', () => s.destroy());
});
srv.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso. O simulador já está aberto?` : e); exemplo.kill(); process.exit(1); });
await Promise.race([new Promise((r) => { exemplo.once('message', r); exemplo.once('exit', r); }), new Promise((r) => setTimeout(r, 5000))]); // abre ja com a live de exemplo pronta
srv.listen(PORTA, HOST, () => console.log(`Simulador aberto em http://localhost:${PORTA}`));
for (const x of ['SIGINT', 'SIGTERM']) process.on(x, () => { motor.parar(); exemplo.kill(); process.exit(0); });
