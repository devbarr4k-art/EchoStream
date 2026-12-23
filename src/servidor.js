import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {} // opcional
const { Acesso, Aviso, igual } = await import('./acesso.js');
const { Casas } = await import('./casas.js');
const { Clientes } = await import('./clientes.js');
const { InfinitePay } = await import('./infinitepay.js');
const { Correio } = await import('./correio.js');

const PORTA = Number(process.env.PORT || process.env.PORTA || 4870), HOST = process.env.HOST || '127.0.0.1';
const SENHA = process.env.SENHA_PAINEL || '', LOCAL = ['127.0.0.1', 'localhost'].includes(HOST);
if (!LOCAL && SENHA.length < 12) { console.error('Para abrir na web, defina SENHA_PAINEL com pelo menos 12 caracteres.'); process.exit(1); }
if (!LOCAL && process.env.URL_PUBLICA && !process.env.URL_PUBLICA.startsWith('https://')) { console.error('URL_PUBLICA precisa começar com https://.'); process.exit(1); }
if (SENHA && SENHA.length < 12) { console.error('SENHA_PAINEL precisa de pelo menos 12 caracteres.'); process.exit(1); }
// VENDAS=1 abre o cadastro de clientes. Antes disso, so a equipe entra.
const VENDAS = process.env.VENDAS === '1', FALTA = [['CHAVE_DADOS', 32], ['EMPRESA_NOME', 2], ['EMPRESA_DOC', 11], ['EMPRESA_EMAIL', 5]].filter(([k, n]) => (process.env[k] || '').length < n).map(([k]) => k);
if (VENDAS && (FALTA.length || !SENHA)) { console.error('Para abrir as vendas, preencha: ' + [...FALTA, ...(SENHA ? [] : ['SENHA_PAINEL'])].join(', ') + '.'); process.exit(1); }
const PORTA_EX = Number(process.env.PORTA_EXEMPLO || 4871), CHAVE_EX = randomBytes(24).toString('hex');
const pasta = process.env.PASTA_DADOS || fileURLToPath(new URL('../dados/', import.meta.url));

const exemplo = fork(fileURLToPath(new URL('../exemplo/plataforma.js', import.meta.url)), { env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot || '', PORTA_EXEMPLO: String(PORTA_EX), SIM_KEY: CHAVE_EX } });
exemplo.on('error', (e) => console.error('Live de exemplo:', e.message));
const URL_EX = `http://localhost:${PORTA_EX}`;

const correio = new Correio(), BASE = (process.env.URL_PUBLICA || `http://localhost:${PORTA}`).replace(/\/+$/, '');
const clientes = VENDAS ? new Clientes({ pasta, pagar: new InfinitePay(), correio, base: BASE }) : null;
const casas = new Casas({ pasta, clientes, exemplo: { url: URL_EX, chave: CHAVE_EX } });

// Cada acao recebe o que veio da tela, o canal aberto e a casa de quem pediu.
const acoes = {
  '/ligar': (b, d, casa) => casas.ligar(casa, d, b),
  '/desligar': (b, d) => d.desligar(),
  '/pedido/criar': (b, d) => d.criar(b),
  '/pedido/repetir': (b, d) => d.repetir(b.id),
  '/pedido/parar-tudo': (b, d) => d.pararTudo(),
  '/pedido/parar': (b, d) => d.parar(b.id),
  '/pedido/mudar': (b, d) => d.mudar(b),
  '/enquete': (b, d) => d.lerEnquete(),
  '/deck': (b, d, casa) => { const c = d.chaveDeck(!!b.nova), n = casa.numero(d); return casa.equipe && n === 1 ? c : `${casa.id}.${n}.${c}`; },
  '/deck/acao': (b, d) => d.botao(String(b.acao || ''), new URLSearchParams(Object.entries(b.q || {}).map(([k, v]) => [k, String(v)]))),
  '/kit': (b, d) => d.kit(b.qual),
  '/agitar': (b, d) => d.m.agitar(b.segundos),
  '/falar': (b, d) => d.m.falarComo(b.nome, b.texto),
  '/rolando': (b, d) => d.m.rolando(b.texto),
  '/gemini': (b, d) => d.chaveGemini(b.chave),
  '/ajustes': (b, d) => d.salvarAjustes(b),
  '/evento': (b, d) => d.m.evento(b.qual),
  '/conta/criar': (b, d) => d.m.conta(b, true),
  '/conta/conectar': (b, d) => d.m.conta(b, false),
  '/conta/esquecer': (b, d) => d.m.esquecer(b.email),
  '/limpar': (b, d) => d.limpar(),
  '/zerar': (b, d) => d.m.zerarNumeros(),
  '/canal/criar': (b, d, casa) => casa.novoCanal(b.nome),
  '/canal/nome': (b, d, casa) => casa.renomear(b.id, b.nome),
  '/canal/tirar': (b, d, casa) => casa.tirarCanal(b.id),
  '/api/nova': (b, d, casa) => casa.novaApi(),
};
const daEquipe = {
  '/pessoa/liberar': (b) => acesso.liberar(b),
  '/pessoa/tirar': (b) => acesso.tirar(b),
  '/pronta/criar': (b) => casas.porPronta(b),
  '/pronta/tirar': (b) => casas.tirarPronta(b.id),
  '/equipe/clientes': () => clientes?.equipe() || null,
  '/equipe/cupom': (b) => clientes.porCupom(b),
  '/equipe/cupom/tirar': (b) => clientes.tirarCupom(b.codigo),
  '/equipe/dias': (b) => clientes.darDias(b),
  '/equipe/devolvido': (b) => clientes.devolvido(b),
};

// --- Entrada: senha da equipe, Google ou Twitch.
const WEB = !LOCAL || process.env.PROXY === '1';
const acesso = new Acesso({ pasta, base: BASE });
if (clientes) acesso.cliente = (tipo, id, valor, extra) => clientes.rede(tipo, id, valor, extra);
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
const csp = (extra = '') => ["default-src 'self'", `script-src 'self'${extra} https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/`, "script-src-attr 'none'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:",
  "connect-src 'self' https://www.google.com/recaptcha/", 'frame-src https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/ https://player.twitch.tv https://player.kick.com', "frame-ancestors 'none'", "base-uri 'none'", "object-src 'none'", "form-action 'self'"].join('; ');
const SEG = { 'content-security-policy': csp(), 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()', 'cross-origin-opener-policy': 'same-origin', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', ...(HTTPS && { 'strict-transport-security': 'max-age=63072000; includeSubDomains' }) };
const TIPO = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', md: 'text/markdown; charset=utf-8' };
const PAGINAS = { '/': 'index.html', '/painel': 'painel.html', '/ferramentas': 'ferramentas.html', '/integrar': 'integrar.html', '/termos': 'termos.html', '/tela': 'tela.html' };
for (const a of ['home.js', 'planos.js', 'ferramentas.js', 'termos.js', 'tela.js', 'INTEGRAR.md', 'painel.js', 'marca.js', 'marca.css', 'icone.svg']) PAGINAS['/' + a] = a;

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
    const bt = get && /^\/botao\/(?:([a-z0-9]{6,32})\.(\d{1,3})\.)?([a-f0-9]{48})\/([a-z]+)$/.exec(cam);
    if (bt) {
      acesso.limitar('botao:' + ip(q), 60, 60);
      const casa = !bt[1] || bt[1] === 'equipe' ? casas.equipe : clientes?.limites(bt[1]) ? casas.de(bt[1]) : null, d = casa?.canais.get(Number(bt[2] || 1));
      if (!d || !igual(bt[3], d.chaveDeck())) { acesso.limitar('botao-errado:' + ip(q), 20, 600); return json(404, { erro: 'Não encontrado.' }); }
      return json(200, { ok: true, mensagem: await d.botao(bt[4], new URLSearchParams(busca)) });
    }
    if (get && cam === '/entrada') return json(200, { google: !!acesso.chaves('google'), twitch: !!acesso.chaves('twitch'), captcha: acesso.confiavel(biscoito(q, 'humano')) ? null : acesso.captcha(), vendas: VENDAS, email: correio.ligado(), suporte: /^https:\/\//.test(process.env.SUPORTE_URL || '') ? process.env.SUPORTE_URL : null, empresa: VENDAS ? { nome: process.env.EMPRESA_NOME, doc: process.env.EMPRESA_DOC, email: process.env.EMPRESA_EMAIL } : null });
    const rede = SENHA && get && /^\/entrar\/(google|twitch)(\/volta)?$/.exec(cam);
    if (rede) {
      const [, tipo, volta] = rede; acesso.limitar('rede:' + ip(q), 40, 600);
      if (!volta) {
        if (q.headers.host !== new URL(acesso.base).host) return ir(acesso.base + cam); // o login precisa voltar para o mesmo endereco
        const b = new URLSearchParams(busca), ida = acesso.ida(tipo, { aceito: b.get('aceito') === '1', plano: b.get('plano'), periodo: b.get('periodo'), indicacao: b.get('ref') }); if (!ida) return ir('/painel?erro=' + tipo);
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
    // Aviso da InfinitePay: 400 faz ela tentar de novo mais tarde.
    if (post && cam === '/pagamento/aviso' && clientes) {
      acesso.limitar('aviso:' + ip(q), 60, 60); const b = await corpo(); let ok = false;
      try { ok = await clientes.confirmarPagamento({ nsu: b.order_nsu, transacao: b.transaction_nsu, slug: b.invoice_slug, recibo: b.receipt_url }); } catch (e) { console.error('[aviso]', e.message); }
      return json(ok ? 200 : 400, { ok });
    }
    const api = /^\/api\/v1\/(estado|pedidos)(?:\/(\d+)\/(parar|repetir))?$/.exec(cam);
    if (api) {
      acesso.limitar('api:' + ip(q), 120, 60); const casa = casas.porApi(/^Bearer (\S+)$/.exec(q.headers.authorization || '')?.[1]);
      if (!casa) return json(401, { erro: 'Chave da API inválida.' }); if (!casa.equipe && !clientes.limites(casa.id)) return json(402, { erro: 'A assinatura não está ativa.' });
      const n = Number(new URLSearchParams(busca).get('canal') || 1), d = casa.canais.get(n); if (!d) return json(404, { erro: 'Canal não encontrado.' });
      if (get && !api[2]) { const { log, serie, ajustes, contas, nomes, plataforma, ...e } = d.estado(); return json(200, api[1] === 'pedidos' ? { pedidos: e.pedidos } : { ...e, canal: n }); }
      if (post && api[1] === 'pedidos' && !api[2]) return json(201, { id: await d.criar(await corpo()) });
      if (post && api[2]) { const x = await d[api[3]](Number(api[2])); return json(200, { ok: true, id: api[3] === 'repetir' ? x : Number(api[2]) }); }
      return json(404, { erro: 'Não encontrado.' });
    }
    if (post && clientes && ['/cadastro', '/confirmar', '/esqueci', '/trocar-senha'].includes(cam)) {
      const b = await corpo(), entra = (c) => json(200, { ok: true }, { 'set-cookie': [abrir({ tipo: 'cliente', id: c.id }), cartao].filter(Boolean) }); let cartao;
      acesso.limitar(cam + ip(q), 10, 3600);
      if (cam === '/confirmar') return entra(await clientes.confirmar(b.codigo));
      if (cam === '/trocar-senha') { const c = await clientes.trocarSenha(b.codigo, b.senha); acesso.sairDe(c.id); return entra(c); }
      if (!acesso.confiavel(biscoito(q, 'humano'))) cartao = `humano=${await acesso.humano(b.captcha)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${SEGURO}`;
      if (cam === '/esqueci') { await clientes.esqueci(b.email); return json(200, { ok: true }, cartao && { 'set-cookie': cartao }); }
      acesso.limitar('novas:' + ip(q), 4, 86400, 'Muitas contas criadas hoje nesta internet.'); return entra(await clientes.criar(b));
    }
    if (post && cam === '/entrar') {
      const b = await corpo(); let cartao;
      acesso.limitar('entrar:' + ip(q), 8, 600, 'Muitas tentativas. Espere 10 minutos.');
      if (!acesso.confiavel(biscoito(q, 'humano'))) cartao = `humano=${await acesso.humano(b.captcha)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${SEGURO}`;
      if (b.email && clientes) {
        acesso.limitar('email:' + String(b.email).toLowerCase(), 20, 3600, 'Muitas tentativas nessa conta. Espere uma hora ou troque a senha.');
        const c = await clientes.entrar(b.email, b.senha); if (c) acesso.perdoar('entrar:' + ip(q));
        return json(c ? 200 : 422, c ? { ok: true } : { erro: 'E-mail ou senha incorretos.' }, { 'set-cookie': [c && abrir({ tipo: 'cliente', id: c.id }), cartao].filter(Boolean) });
      }
      const certa = SENHA && igual(b.senha || '', SENHA); if (certa) acesso.perdoar('entrar:' + ip(q));
      return json(certa ? 200 : 422, certa ? { ok: true } : { erro: 'Senha incorreta.' }, { 'set-cookie': [certa && abrir({ tipo: 'senha' }), cartao].filter(Boolean) });
    }
    const eu = quem(q); if (!eu) return json(401, { erro: 'Entre para continuar.' });
    if (post && cam === '/sair') { acesso.fechar(biscoito(q, 'sim')); return json(200, {}, { 'set-cookie': `sim=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${SEGURO}` }); }
    const cliente = eu.tipo === 'cliente' ? clientes?.por(eu.id) : null; if (eu.tipo === 'cliente' && !cliente) return json(401, { erro: 'Entre para continuar.' });
    if (post && cliente) {
      if (cam === '/assinatura') { acesso.limitar('assinar:' + cliente.id, 40, 3600); const x = await clientes.assinatura(cliente, await corpo()); casas.vigiar(); return json(200, { ok: true, extra: x }); }
      if (cam === '/pagamento/volta') { acesso.limitar('volta:' + cliente.id, 40, 3600); const b = await corpo(); return json(200, { ok: true, extra: { pago: await clientes.confirmarPagamento(b, cliente.id) } }); }
      if (cam === '/reenviar') { acesso.limitar('reenviar:' + cliente.id, 4, 3600); if (!cliente.confirmado) await clientes.mandarConfirmacao(cliente); return json(200, { ok: true }); }
    }
    const conta = cliente && clientes.resumo(cliente), liberado = !cliente || !!clientes.limites(cliente.id);
    if (!liberado) { // parado: so a assinatura continua aberta
      if (get && cam === '/estado') return json(200, { parado: true, comSenha: true, eu: { tipo: 'cliente', valor: cliente.valor }, assinatura: conta });
      return json(402, { erro: cliente.confirmado ? 'Assine um plano para usar o painel.' : 'Confirme o seu e-mail para começar.' });
    }
    const casa = casas.de(cliente ? cliente.id : 'equipe'), P = new URLSearchParams(busca), n = Number(P.get('c')) || 1, d = casa.canal(n);
    if (get && cam === '/relatorio.csv') { r.writeHead(200, { ...SEG, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="echostream.csv"' }); return r.end(d.relatorio()); }
    if (get && cam === '/exemplo/') {
      const x = await fetch(URL_EX + '/'); r.writeHead(x.status, { ...SEG, 'content-security-policy': csp(" 'unsafe-inline'"), 'content-type': TIPO.html }); return r.end(await x.text());
    }
    if (get && cam === '/estado') {
      const s = d.estado(), pl = s.plataforma;
      if (pl?.interno) s.plataforma = { exemplo: true, canal: 'teste' }; else if (pl?.pronta) s.plataforma = { pronta: pl.pronta, canal: pl.canal, nome: casas.prontas.find((x) => x.id === pl.pronta)?.nome };
      return json(200, { ...s, comSenha: !!SENHA, vendas: VENDAS, canalAtual: casa.numero(d), canais: casa.lista.map((c) => { const x = casa.canais.get(c.id); return { ...c, robos: x.m.ativos.size, ligado: !!x.m.p }; }), plano: { ...casa.plano(), acoes: cliente ? casa.plano().acoes : null, restam: cliente ? casa.limites(n).acoes : null }, temApi: !!casa.api,
        prontas: casas.prontas.map((x) => ({ id: x.id, nome: x.nome, ...(!cliente && { url: x.url }) })), eu: { tipo: eu.tipo, valor: cliente ? cliente.valor : eu.valor }, assinatura: conta, pessoas: cliente ? [] : acesso.pessoas.map(({ tipo, valor, id }) => ({ tipo, valor, entrou: !!id })) });
    }
    const lista = !cliente && Object.hasOwn(daEquipe, cam) ? daEquipe : acoes, acao = post && Object.hasOwn(lista, cam) && lista[cam];
    if (!acao || (lista === daEquipe && cam.startsWith('/equipe/') && !clientes)) return json(404, { erro: 'Não encontrado.' });
    acesso.limitar('acao:' + (cliente?.id || ip(q)), 240, 60);
    json(200, { ok: true, extra: await acao(await corpo(), d, casa) });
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
  const m = /^\/exemplo\/chat\?(?:canal=teste|c=(\d{1,3}))$/.exec(q.url), eu = m && q.headers.origin && origemOk(q) && quem(q);
  if (!eu || (eu.tipo === 'cliente' && !clientes?.limites(eu.id))) return s.end('HTTP/1.1 403 Forbidden\r\n\r\n');
  const id = eu.tipo === 'cliente' ? eu.id : 'equipe', n = Number(m[1] || 1), canal = id === 'equipe' && n === 1 ? 'teste' : `${id}-${n}`;
  const d = net.connect(PORTA_EX, '127.0.0.1', () => {
    d.write(`GET /chat?canal=${canal} HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: ${q.headers['sec-websocket-key']}\r\n\r\n`);
    d.write(cab); s.pipe(d).pipe(s);
  });
  d.on('error', () => s.destroy()); s.on('close', () => d.destroy()); d.on('close', () => s.destroy());
});
srv.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `A porta ${PORTA} já está em uso. O simulador já está aberto?` : e); exemplo.kill(); process.exit(1); });
await Promise.race([new Promise((r) => { exemplo.once('message', r); exemplo.once('exit', r); }), new Promise((r) => setTimeout(r, 5000))]); // abre ja com a live de exemplo pronta
if (clientes) {
  const { existsSync } = await import('node:fs'); // clientes com pedido esperando voltam a ser vigiados
  for (const c of clientes.lista) if (clientes.limites(c.id) && existsSync(`${pasta}/clientes/${c.id}`)) try { casas.de(c.id); } catch (e) { console.error('[casa]', c.id, e.message); }
  setInterval(() => casas.vigiar(), 30000).unref(); setInterval(() => clientes.girar().catch((e) => console.error('[clientes]', e.message)), 36e5).unref();
}
srv.listen(PORTA, HOST, () => console.log(`Simulador aberto em http://localhost:${PORTA}`));
for (const x of ['SIGINT', 'SIGTERM']) process.on(x, () => { casas.parar(); exemplo.kill(); process.exit(0); });
