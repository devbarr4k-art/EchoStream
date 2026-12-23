import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fork } from 'node:child_process';
import WebSocket from 'ws';
import { Motor } from './src/motor.js';
import { IA } from './src/ia.js';
import { Acesso } from './src/acesso.js';
import { Pedidos } from './src/pedidos.js';
import { Contas } from './src/contas.js';
import { Plataforma } from './src/conector.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const P = Number(process.env.PORTA_TESTE || 4899);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, ms = 20000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('tempo esgotado'); await espera(50); } };
const cfg = { url: `http://localhost:${P}`, canal: 'teste', chave: 'chave-de-teste' };
let filho;
test.before(async () => { filho = fork('./exemplo/plataforma.js', { env: { ...process.env, PORTA_EXEMPLO: String(P) }, silent: true }); await new Promise((r) => filho.stdout.once('data', r)); });
test.after(() => filho.kill());

test('entrada, raid, chat, filtro, saida e limpeza', async () => {
  const m = new Motor(); await m.ligar(cfg);
  m.ajustar({ alvo: 100, segundos: 2, msgs: 40, filtro: 25 });
  await ate(() => m.ativos.size === 100);
  m.raid(400); await ate(() => m.ativos.size === 500);
  await espera(2500);
  assert.equal(m.viewsSite, 501); assert.equal(m.esperado(), 501);
  await espera(10500);
  const e = m.estado();
  assert.ok(e.recebidas > 100); assert.equal(e.perdidas, 0); assert.equal(e.quedas, 0);
  assert.ok(e.barradas > 0); assert.ok(e.passaram > 0);
  m.ajustar({ alvo: 0, segundos: 1, msgs: 0, filtro: 0 }); await ate(() => m.ativos.size === 0);
  assert.equal(m.quedas, 0);
  assert.ok((await m.limpar()).apagados >= 501);
});
test('recusa chave errada', async () => { await assert.rejects(new Motor().ligar({ ...cfg, chave: 'x' }), /recusou a chave/); });
test('recusa plataforma fora do ambiente de teste e sem porta de teste', async () => {
  let resp = [200, '{"ambiente":"producao","views":3}'];
  const s = http.createServer((q, r) => { r.writeHead(resp[0]); r.end(resp[1]); }).listen(P + 1);
  await assert.rejects(new Motor().ligar({ ...cfg, url: `http://localhost:${P + 1}` }), /ambiente de teste/);
  resp = [404, '']; await assert.rejects(new Motor().ligar({ ...cfg, url: `http://localhost:${P + 1}` }), /porta de teste/);
  s.closeAllConnections(); s.close();
});
const pessoa = async () => { const w = new WebSocket(`ws://localhost:${P}/chat?canal=teste`); await new Promise((r) => w.on('open', r)); return w; };
test('robos respondem pessoa de verdade, @ e eventos', async () => {
  const m = new Motor(); await m.ligar(cfg);
  m.ajustar({ alvo: 30, segundos: 1, msgs: 0, filtro: 0 }); await ate(() => m.ativos.size === 30);
  const w = await pessoa(), alvo = [...m.nomes.keys()][7], tem = (f) => () => m.log.some(f);
  w.send(JSON.stringify({ tipo: 'chat', texto: `@${alvo} tudo bem?` }));
  await ate(tem((x) => x.nome === alvo && x.texto.startsWith('@visitante')), 6000);
  assert.equal(m.pessoas, 1);
  const antes = m.recebidas; m.evento('jogada'); await espera(8000); assert.equal(m.recebidas - antes, 9);
  w.close(); await m.limpar();
});
test('modo so seguidores: quem aceita segue e fala, quem nao aceita fica barrado', async () => {
  const w = await pessoa(); w.send(JSON.stringify({ tipo: 'modo', ligado: true }));
  const m = new Motor(); await m.ligar(cfg);
  m.ajustar({ alvo: 20, segundos: 1, msgs: 5, filtro: 0, seguir: 0 });
  await ate(() => m.bloqueadas >= 5); await espera(4500);
  assert.equal(m.seguiram, 0); assert.equal(m.recebidas, 0); assert.equal(m.perdidas, 0);
  await m.limpar(); await m.ligar(cfg);
  m.ajustar({ alvo: 20, segundos: 1, msgs: 5, filtro: 0, seguir: 100 });
  await ate(() => m.seguiram >= 5 && m.recebidas >= 10); assert.ok(m.soSeguidores);
  await espera(10500); assert.equal(m.perdidas, 0);
  w.send(JSON.stringify({ tipo: 'modo', ligado: false })); await m.limpar(); w.close();
});
test('contas: criar, conectar, usar so elas, seguir, guardar e remover', async () => {
  const arq = join(mkdtempSync(join(tmpdir(), 'sim-')), 'contas.json');
  const m = new Motor(undefined, new Contas(arq)); await m.ligar(cfg);
  for (const i of [1, 2, 3]) await m.conta({ nome: 'conta' + i, email: `c${i}@teste.local`, senha: 'abc' + i }, true);
  await assert.rejects(m.conta({ nome: 'x', email: 'c1@teste.local', senha: 'z' }, true), /já está conectada/);
  await assert.rejects(m.conta({ email: 'c9@teste.local', senha: 'z' }), /incorretos/);
  assert.throws(() => m.ajustar({ alvo: 4, segundos: 1, msgs: 1, filtro: 0, soContas: 'on' }), /Só há 3 contas/);
  m.ajustar({ alvo: 10, segundos: 1, msgs: 3, filtro: 0 }); await ate(() => m.ativos.size === 10);
  assert.equal([...m.ativos.values()].filter((r) => r.sessao.conta).length, 3);
  const w = await pessoa(); w.send(JSON.stringify({ tipo: 'modo', ligado: true }));
  m.ajustar({ alvo: 3, segundos: 1, msgs: 4, filtro: 0, soContas: 'on' });
  await ate(() => m.ativos.size === 3 && [...m.ativos.values()].every((r) => r.sessao.conta));
  await ate(() => m.seguiram >= 1 && m.log.some((x) => /^conta[123]$/.test(x.nome)));
  w.send(JSON.stringify({ tipo: 'modo', ligado: false })); w.close();
  assert.ok(!JSON.stringify(m.estado()).includes('abc1'));
  await m.limpar();
  const n = new Motor(undefined, new Contas(arq)); await n.ligar(cfg); await ate(() => n.logadas.size === 3);
  n.esquecer('c2@teste.local'); assert.equal(n.estado().contas.length, 2);
  await n.conta({ email: 'c2@teste.local', senha: 'abc2' }); assert.equal(n.logadas.size, 3);
  n.parar();
  const longe = new Plataforma({ url: 'http://exemplo.test', chave: 'x', canal: 'y' });
  await assert.rejects(longe.entrar({ email: 'a@b', senha: 'c' }), /https/);
});
test('pedidos: views nao falam, chat fala, seguidores, limite, parar', async () => {
  const m = new Motor(), d = new Pedidos(m); await d.ligar({ ...cfg });
  await d.criar({ tipo: 'views', qtd: 40, entrega: 1, minutos: 'parar' }); await ate(() => m.ativos.size === 40); await espera(1500);
  assert.equal(m.enviadas, 0);
  await d.criar({ tipo: 'chat', qtd: 20, entrega: 1, minutos: 5, ritmo: 'agitado' }); await ate(() => m.recebidas > 3 && m.ativos.size === 60);
  assert.equal(m.estado().falando, 20);
  await d.criar({ tipo: 'seguidores', qtd: 30, entrega: 1 }); await ate(() => d.lista[0].situacao === 'concluido'); assert.equal(m.seguiram, 30);
  await assert.rejects(d.criar({ tipo: 'views', qtd: 5000, entrega: 1, minutos: 5 }), /Cabem mais/);
  await assert.rejects(d.criar({ tipo: 'views', qtd: 'x', entrega: 1, minutos: 5 }), /Quantidade/);
  d.parar(1); await ate(() => m.ativos.size === 20 && d.lista.at(-1).situacao === 'parado', 9000);
  assert.ok(!JSON.stringify(d.estado()).includes(cfg.chave));
  await d.limpar(); assert.equal(d.ativos().length, 0); clearInterval(d.relogio);
});
test('painel: lista propria, falar como, agito, mudar quantidade, esperar e parar com a live', async () => {
  const m = new Motor(), d = new Pedidos(m), w = await pessoa(), live = (v) => w.send(JSON.stringify({ tipo: 'live', ligada: v }));
  live(false); await espera(200); await d.ligar({ ...cfg });
  await d.criar({ tipo: 'chat', qtd: 20, entrega: 1, minutos: 'parar', ritmo: 'agitado', lista: 'oi {canal}\n\nvalor {nada}', esperar: 'on', junto: 'on' });
  await espera(1500); assert.equal(d.lista[0].situacao, 'aguardando'); assert.equal(m.ativos.size, 0);
  live(true); await ate(() => m.ativos.size === 20);
  await ate(() => m.log.some((x) => x.texto === 'oi teste') && m.log.some((x) => x.texto === 'valor {nada}'), 15000);
  assert.ok(m.log.every((x) => ['oi teste', 'valor {nada}'].includes(x.texto)));
  const nome = m.falantes()[3]; m.falarComo(nome, 'mensagem minha'); await ate(() => m.log.some((x) => x.nome === nome && x.texto === 'mensagem minha'));
  assert.throws(() => m.falarComo('ninguem', 'x'), /não está no chat/);
  const antes = m.enviadas; m.agitar(5); await espera(4000); assert.ok(m.enviadas - antes > 15);
  d.mudar({ id: 1, qtd: 35 }); await ate(() => m.ativos.size === 35); d.mudar({ id: 1, qtd: 10 }); await ate(() => m.ativos.size === 10);
  live(false); await ate(() => m.ativos.size === 0 && d.lista[0].situacao === 'concluido', 12000); live(true);
  await d.limpar(); clearInterval(d.relogio); w.close();
});
test('gemini: chave, pedido com tela e contexto, limite gratis', async () => {
  let ultimo, status = 200;
  const buscar = async (u, o) => {
    if (u.includes('/models?')) return new Response('{}', { status: o.headers['x-goog-api-key'].startsWith('boa') ? 200 : 400 });
    ultimo = { u, o, b: JSON.parse(o.body) }; if (status !== 200) return new Response('{}', { status });
    const nome = ultimo.b.input[0].text.match(/- (\S+):/)[1];
    return Response.json({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ falas: [{ nome, texto: 'olha a mira dele' }] }) }] }] });
  };
  const ia = new IA(null, { chave: '', buscar }), m = new Motor(ia), pasta = mkdtempSync(join(tmpdir(), 'sim-')), d = new Pedidos(m, pasta);
  await d.ligar({ ...cfg }); const ped = { tipo: 'ia', qtd: 10, entrega: 1, minutos: 'parar', ritmo: 'agitado', clima: 'zoeiro' };
  await assert.rejects(d.criar(ped), /chave grátis do Gemini/); await assert.rejects(d.chaveGemini('ruim_ruim_ruim_ruim_1'), /recusou/);
  await d.chaveGemini('boa_boa_boa_boa_boa_1'); assert.ok(!JSON.stringify(d.estado()).includes('boa_boa'));
  m.p.imagem = async () => ({ tipo: 'image/jpeg', dados: 'QUJD' }); m.rolando('clutch 1 contra 3'); await d.criar(ped);
  await ate(() => m.log.some((x) => x.texto === 'olha a mira dele'), 15000);
  assert.match(ultimo.u, /v1beta\/interactions$/); assert.equal(ultimo.b.store, false); assert.deepEqual(ultimo.b.input[1], { type: 'image', data: 'QUJD', mime_type: 'image/jpeg' });
  assert.match(ultimo.b.input[0].text, /clutch 1 contra 3/); assert.match(ultimo.b.input[0].text, /zoeiro/); assert.equal(m.estado().ia.gasto, 0); assert.ok(m.estado().ia.viuTela);
  status = 429; ia.ultima = 0; m.conversa.deIA = []; await ate(() => /limite grátis/.test(m.estado().erro)); assert.ok(ia.livreEm > Date.now() + 50000); assert.ok(!ia.ocupada);
  const n = m.recebidas; await ate(() => m.recebidas > n + 2); // segue com as falas prontas
  await d.limpar(); clearInterval(d.relogio);
  const jpg = http.createServer((q, r) => { r.writeHead(200, { 'content-type': q.url.includes('ruim') ? 'text/html' : 'image/jpeg' }); r.end('ABC'); }).listen(P + 1);
  const pl = (canal) => new Plataforma({ url: `http://localhost:${P + 1}`, chave: 'x', canal });
  assert.deepEqual(await pl('ok').imagem(), { tipo: 'image/jpeg', dados: 'QUJD' }); assert.equal(await pl('ruim').imagem(), null); jpg.closeAllConnections(); jpg.close();
});
test('avulsos: clipe, video, enquete e botoes', async () => {
  const m = new Motor(), d = new Pedidos(m); await d.ligar({ ...cfg });
  const fim = (x) => ate(() => d.lista[0].situacao !== 'ativo').then(() => assert.equal(d.lista[0].situacao, x));
  await d.criar({ tipo: 'clipe', qtd: 25, entrega: 1, alvo: 'https://x.test/clipe1' }); await fim('concluido'); assert.equal(d.lista[0].feito, 25);
  await d.criar({ tipo: 'vod', qtd: 12, entrega: 1, alvo: 'video1' }); await fim('concluido');
  await d.criar({ tipo: 'vod', qtd: 12, entrega: 1, alvo: 'nada' }); await fim('falhou'); assert.match(d.lista[0].motivo, /não encontrado/);
  await d.criar({ tipo: 'enquete', entrega: 1, votos: { cs2: 9, valorant: '4', conversa: '' } }); await fim('concluido');
  assert.deepEqual((await d.lerEnquete()).opcoes.map((o) => o.votos), [9, 4, 0]);
  await assert.rejects(d.criar({ tipo: 'enquete', entrega: 1, votos: { cs2: 0 } }), /pelo menos um voto/); await assert.rejects(d.criar({ tipo: 'enquete', entrega: 1, votos: { outra: 2 } }), /mudou/);
  assert.equal(m.ativos.size, 0);
  await d.botao('chatbot', new URLSearchParams('qtd=15&chegam=1')); await ate(() => m.ativos.size === 15); await d.botao('explosao', new URLSearchParams('seg=5')); await d.botao('parar', new URLSearchParams());
  await ate(() => m.ativos.size === 0, 9000); await assert.rejects(d.botao('xx', new URLSearchParams()), /desconhecido/);
  const k = d.chaveDeck(); assert.equal(d.chaveDeck(), k); assert.notEqual(d.chaveDeck(true), k); assert.ok(!JSON.stringify(d.estado()).includes(d.deck));
  await d.limpar(); clearInterval(d.relogio);
});
test('login: google e twitch so para liberados, volta conferida, limite e robo', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'sim-')), pedidos = []; let conta = { sub: 'g1', email: 'Socio@Teste.dev', email_verified: true }, tw = { id: 't1', login: 'socio' }, humano = false;
  const buscar = async (u, o) => { pedidos.push([u, o]); return Response.json(u.includes('siteverify') ? { success: humano } : u.includes('token') ? { access_token: 'x' } : u.includes('userinfo') ? conta : { data: [tw] }); };
  const env = { GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gs', TWITCH_CLIENT_ID: 'tid', TWITCH_CLIENT_SECRET: 'ts' }, a = new Acesso({ pasta, env, buscar, base: 'https://painel.test/' });
  const entrar = async (t, mexe) => { const i = a.ida(t), q = new URLSearchParams({ code: 'c', state: i.estado }); return a.chegada(t, q, mexe ?? i.estado); };
  assert.equal(new URL(a.ida('google').url).searchParams.get('redirect_uri'), 'https://painel.test/entrar/google/volta');
  assert.deepEqual(await entrar('google'), { erro: 'negado' }); a.liberar({ tipo: 'google', valor: 'socio@teste.dev' });
  assert.deepEqual(await entrar('google', 'outro'), { erro: 'link' }); assert.deepEqual(await a.chegada('google', new URLSearchParams({ code: 'c', state: 'zz' }), 'zz'), { erro: 'link' });
  const { pessoa } = await entrar('google'); assert.equal(pessoa.valor, 'socio@teste.dev'); assert.match(String(pedidos.find(([u]) => u.includes('googleapis.com/token'))[1].body), /code_verifier=/);
  conta = { ...conta, sub: 'g2' }; assert.deepEqual(await entrar('google'), { erro: 'negado' }); conta = { sub: 'g1', email: 'socio@teste.dev', email_verified: false }; assert.deepEqual(await entrar('google'), { erro: 'negado' });
  a.liberar({ tipo: 'twitch', valor: '@Socio' }); assert.equal((await entrar('twitch')).pessoa.valor, 'socio'); assert.throws(() => a.liberar({ tipo: 'twitch', valor: 'socio' }), /já está/);
  const c = a.abrir(pessoa); assert.ok(a.sessao(c)); assert.ok(![...a.sessoes.keys()].includes(c)); a.tirar({ tipo: 'google', valor: 'socio@teste.dev' }); assert.equal(a.sessao(c), null);
  assert.equal(new Acesso({ pasta, env: {}, base: 'https://x' }).pessoas[0].id, 't1'); assert.equal(new Acesso({ pasta, env: {}, base: 'https://x' }).ida('google'), null);
  for (let i = 0; i < 3; i++) a.limitar('k', 3, 60); assert.throws(() => a.limitar('k', 3, 60), /Muitas/);
  assert.ok(a.confiavel()); Object.assign(env, { RECAPTCHA_SITE_KEY: 's', RECAPTCHA_SECRET_KEY: 'z' }); assert.ok(!a.confiavel('9999999999999.falso')); await assert.rejects(a.humano('r'), /não passou/); humano = true; assert.ok(a.confiavel(await a.humano('r')));
});
test('web: exige senha, login, origem e limite de tentativas', async () => {
  const pt = P + 5, base = `http://127.0.0.1:${pt}`, env = { ...process.env, PORTA: String(pt), PORTA_EXEMPLO: String(P + 6), PASTA_DADOS: mkdtempSync(join(tmpdir(), 'sim-')), HOST: '0.0.0.0' };
  const fraca = fork('./src/servidor.js', { env: { ...env, SENHA_PAINEL: '' }, silent: true }); assert.equal(await new Promise((r) => fraca.on('exit', r)), 1);
  const s = fork('./src/servidor.js', { env: { ...env, SENHA_PAINEL: 'senha-de-teste-123' }, silent: true });
  try {
    await new Promise((r) => s.stdout.on('data', (x) => String(x).includes('Simulador') && r()));
    const post = (u, b, h) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
    assert.equal((await fetch(base + '/estado')).status, 401); assert.equal((await fetch(base + '/exemplo/')).status, 401); assert.equal((await post('/limpar', {})).status, 401);
    const ok = await post('/entrar', { senha: 'senha-de-teste-123' }), sc = ok.headers.get('set-cookie'), cookie = sc.split(';')[0]; assert.match(sc, /HttpOnly.*SameSite=Strict.*Secure/);
    assert.equal((await fetch(base + '/estado', { headers: { cookie } })).status, 200); assert.equal((await post('/desligar', {}, { cookie, origin: 'http://outro.test' })).status, 403);
    assert.equal((await post('/ligar', { exemplo: true }, { cookie })).status, 200);
    const w = new WebSocket(`ws://127.0.0.1:${pt}/exemplo/chat?canal=teste`, { headers: { cookie, origin: base } }); await new Promise((r, x) => { w.on('message', r); w.on('error', x); }); w.close();
    const n = new WebSocket(`ws://127.0.0.1:${pt}/exemplo/chat?canal=teste`, { headers: { origin: base } }); assert.match((await new Promise((r) => n.on('error', r))).message, /403/);
    const pg = await fetch(base + '/'), cab = pg.headers.get('content-security-policy'); assert.match(cab, /frame-ancestors 'none'/); assert.doesNotMatch(cab.match(/script-src [^;]+/)[0], /unsafe-inline/); assert.match(pg.headers.get('strict-transport-security'), /max-age/);
    const sr = await fetch(base + '/entrar/google', { redirect: 'manual' }); assert.equal(sr.status, 302);
    assert.equal((await post('/pessoa/liberar', { tipo: 'twitch', valor: 'socio' })).status, 401); assert.equal((await post('/pessoa/liberar', { tipo: 'twitch', valor: '@Socio' }, { cookie })).status, 200);
    assert.equal((await post('/ajustes', [1], { cookie })).status, 400); assert.equal((await fetch(base + '/marca.js/../../.env')).status, 401);
    const { extra: deck } = await (await post('/deck', {}, { cookie })).json(); assert.equal((await fetch(`${base}/botao/${deck}/viewbot?qtd=5`)).status, 200); assert.equal((await fetch(`${base}/botao/${'0'.repeat(48)}/viewbot`)).status, 404);
    for (const u of ['/', '/painel', '/marca.js', '/marca.css', '/icone.svg', '/home.js', '/painel.js', '/painel?erro=negado']) assert.equal((await fetch(base + u)).status, 200);
    for (let i = 0; i < 8; i++) assert.equal((await post('/entrar', { senha: 'x' })).status, 422); assert.equal((await post('/entrar', { senha: 'senha-de-teste-123' })).status, 429);
  } finally { s.kill(); }
});
test('IA: usa falas validas, ignora nomes estranhos e volta ao modo pronto se falhar', async () => {
  let pedido, falha = false;
  const cliente = { beta: { messages: { create: async (p) => {
    if (falha) throw new Error('x'); pedido = p;
    const nome = p.messages[0].content.at(-1).text.match(/- (\S+):/)[1];
    return { stop_reason: 'end_turn', usage: { input_tokens: 1000, output_tokens: 500 }, content: [{ type: 'text', text: JSON.stringify({ falas: [{ nome, texto: 'essa smoke foi linda' }, { nome: 'intruso', texto: 'nao pode' }] }) }] };
  } } } };
  const m = new Motor(new IA(cliente)); await m.ligar(cfg);
  m.ajustar({ alvo: 10, segundos: 1, msgs: 3, filtro: 0, tema: 'CS2', ia: 'on' });
  await ate(() => m.log.some((x) => x.texto === 'essa smoke foi linda'));
  assert.match(pedido.messages[0].content.at(-1).text, /CS2/); assert.ok(m.estado().ia.gasto > 0);
  assert.ok(!m.log.some((x) => x.nome === 'intruso'));
  falha = true; m.ia.ultima = 0; await ate(() => m.ia.erro); const r = m.recebidas; await ate(() => m.recebidas > r + 3);
  await m.limpar();
});
test('plataforma caindo conta quedas e nao trava', async () => {
  const m = new Motor(); await m.ligar(cfg);
  m.ajustar({ alvo: 50, segundos: 1, msgs: 5, filtro: 0 }); await ate(() => m.ativos.size === 50);
  filho.kill(); await ate(() => m.quedas >= 50 && m.erro); m.parar();
  assert.equal(m.estado().ligado, false);
});

// --- vendas
import { Casas } from './src/casas.js'; import { Clientes } from './src/clientes.js'; import { PLANOS, TESTE } from './public/planos.js';
import { InfinitePay } from './src/infinitepay.js'; import { Correio } from './src/correio.js';
import { DIA, somaMeses, situacao, limitesDe, cotarCancelamento, subida, anual, proxima } from './src/assinatura.js';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
const pastaNova = () => mkdtempSync(join(tmpdir(), 'es-'));

test('cofre: cifra no disco, recusa chave trocada e arquivo estragado', async () => {
  const { lerArquivo, gravarArquivo } = await import('./src/cofre.js'), d = pastaNova(), a = join(d, 'x.json'), antes = process.env.CHAVE_DADOS;
  try {
    delete process.env.CHAVE_DADOS; gravarArquivo(a, { s: 'segredo' }); assert.match(readFileSync(a, 'utf8'), /segredo/);
    process.env.CHAVE_DADOS = 'k'.repeat(32); assert.deepEqual(lerArquivo(a), { s: 'segredo' }); gravarArquivo(a, { s: 'segredo' }); assert.doesNotMatch(readFileSync(a, 'utf8'), /segredo/); assert.deepEqual(lerArquivo(a), { s: 'segredo' });
    process.env.CHAVE_DADOS = 'z'.repeat(32); assert.throws(() => lerArquivo(a), /Não consegui ler/); writeFileSync(a, '{quebrado'); assert.throws(() => lerArquivo(a)); assert.equal(lerArquivo(join(d, 'nada.json')), null);
  } finally { if (antes) process.env.CHAVE_DADOS = antes; else delete process.env.CHAVE_DADOS; }
});
test('rede: cliente so alcanca endereco publico', async () => {
  const { publico, pedir } = await import('./src/rede.js');
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.9', '169.254.169.254', '172.20.0.1', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '2002:7f00:1::']) assert.equal(publico(ip), false, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(publico(ip), true, ip);
  for (const h of [`http://127.0.0.1:${P}`, `http://localhost:${P}`, `http://[::1]:${P}`, `http://2130706433:${P}`]) await assert.rejects(pedir(h + '/api/sim/status', { fechado: true }), undefined, h);
});
test('casas: clientes separados, limites do plano, canais, contas emprestadas e API', async () => {
  const plano = { robos: 40, chat: 10, canais: 2, acoes: 50 }, vale = new Set(['aaaaaaaa', 'bbbbbbbb']), clientes = { limites: (id) => (vale.has(id) ? plano : null), por: (id) => vale.has(id) && { id } }, pasta = pastaNova();
  const cs = new Casas({ pasta, clientes, exemplo: { url: cfg.url, chave: cfg.chave } }), a = cs.de('aaaaaaaa'), b = cs.de('bbbbbbbb'), a1 = a.canal(1), b1 = b.canal(1);
  try {
    // rede interna e proibida para cliente; a chave da live de exemplo nunca fica com ele
    await assert.rejects(cs.ligar(a, a1, { url: cfg.url, canal: 'teste', chave: cfg.chave, fechado: false, interno: true })); await assert.rejects(cs.ligar(a, a1, { url: 'https://127.0.0.1', canal: 'x', chave: 'x' }));
    await cs.ligar(a, a1, { exemplo: true }); await cs.ligar(b, b1, { exemplo: true }); assert.doesNotMatch(JSON.stringify(a1.estado()), new RegExp(cfg.chave));
    await a1.criar({ tipo: 'views', qtd: 30, entrega: 1, minutos: 5 }); await ate(() => a1.m.ativos.size === 30); assert.equal(b1.m.ativos.size, 0); await ate(() => a1.m.viewsSite >= 30); assert.ok(b1.m.viewsSite < 5);
    const n = a.novoCanal('Segundo'), a2 = a.canal(n); assert.throws(() => a.novoCanal('Terceiro'), /até 2 canais/); assert.equal(a.limites(n).robos, 10);
    await cs.ligar(a, a2, { exemplo: true }); await assert.rejects(async () => a2.criar({ tipo: 'views', qtd: 11, entrega: 1, minutos: 5 })); await assert.rejects(async () => a2.criar({ tipo: 'chat', qtd: 11, entrega: 1, minutos: 5 }));
    await a1.criar({ tipo: 'seguidores', qtd: 40, entrega: 1 }); await assert.rejects(async () => a2.criar({ tipo: 'seguidores', qtd: 40, entrega: 1 })); assert.equal(b.limites(1).acoes, 50);
    // conta da equipe emprestada na plataforma pronta, sem e-mail, e uma por vez
    const eq = cs.equipe.canal(1); await cs.ligar(cs.equipe, eq, cfg); await eq.m.conta({ nome: 'minhaconta', email: 'eu@equipe.test', senha: 'senha12345' }, true); eq.desligar();
    cs.porPronta({ nome: 'Nossa', url: cfg.url, chave: cfg.chave }); b1.desligar(); await cs.ligar(b, b1, { pronta: cs.prontas[0].id, canal: 'canaldobruno' });
    const vb = b1.estado(); assert.ok(vb.contas.some((c) => c.nome === 'minhaconta' && c.emprestada)); assert.doesNotMatch(JSON.stringify(vb), /eu@equipe|senha12345/); assert.equal(cs.emprestimo.pegar(cfg.url, 9).length, 0);
    b1.desligar(); assert.equal(cs.emprestimo.pegar(cfg.url, 9).length, 1);
    const k = a.novaApi(); assert.equal(cs.porApi(k), a); assert.equal(cs.porApi(k.replace('aaaaaaaa', 'bbbbbbbb')), null); assert.equal(cs.porApi('es_equipe_' + '0'.repeat(48)), null); a.novaApi(); assert.equal(cs.porApi(k), null);
    vale.delete('aaaaaaaa'); cs.vigiar(); assert.equal(a1.m.p, null); // assinatura acabou: para na hora
  } finally { cs.parar(); }
});
test('assinatura: datas, tolerancia, subida, anual, cancelamento e devolucao', () => {
  const d = (s) => Date.parse(s + 'T12:00:00Z'); assert.equal(somaMeses(d('2027-01-31'), 1), d('2027-02-28')); assert.equal(somaMeses(d('2028-01-31'), 1), d('2028-02-29')); assert.equal(somaMeses(d('2026-12-31'), 2), d('2027-02-28'));
  const t = d('2027-03-01'), c = { plano: 'ensaio', periodo: 'mensal', cobrancas: [], cancelamentos: [], testeAte: t + 3 * DIA };
  assert.equal(limitesDe(c, t), TESTE); assert.equal(limitesDe(c, t + 4 * DIA), null);
  const x = { status: 'paga', tipo: 'mensalidade', meses: 1, valor: PLANOS.ensaio.mensal, de: t, ate: somaMeses(t, 1), pagaEm: t, criadaEm: t }; c.cobrancas = [x]; c.pagoAte = x.ate;
  assert.equal(situacao(c, t + DIA).tipo, 'ativa'); assert.equal(situacao(c, x.ate - 2 * DIA).tipo, 'vencendo'); assert.equal(situacao(c, x.ate + DIA).tipo, 'atrasada'); assert.equal(situacao(c, x.ate + 4 * DIA).tipo, 'bloqueada');
  const s = subida(c, 'cheia', t).valor; assert.ok(s > 4500 && s <= PLANOS.cheia.mensal - PLANOS.ensaio.mensal + 200, String(s));
  const q = anual(c, 'ensaio', t); assert.equal(q.valor, PLANOS.ensaio.mensal * 10 - PLANOS.ensaio.mensal);
  assert.deepEqual([cotarCancelamento(c, t + 3 * DIA).tipo, cotarCancelamento(c, t + 3 * DIA).devolver], ['arrependimento', x.valor]); assert.equal(cotarCancelamento(c, t + 15 * DIA).devolver, 0);
  const y = { status: 'paga', tipo: 'anual', meses: 12, valor: PLANOS.ensaio.mensal * 10, de: t, ate: somaMeses(t, 12), pagaEm: t, criadaEm: t }, z = { ...c, periodo: 'anual', cobrancas: [y], pagoAte: y.ate };
  assert.equal(cotarCancelamento(z, t + 65 * DIA).devolver, PLANOS.ensaio.mensal * 7); assert.equal(cotarCancelamento(z, t + 330 * DIA).devolver, 0);
});
test('clientes: cadastro, pagamento conferido, repetido, cupom, indicacao e cancelar', async () => {
  let resp = { success: true, paid: true, amount: 0 }, pedidos = []; const buscar = async (u, o) => { const b = JSON.parse(o.body); pedidos.push([u, b]); return { ok: true, status: 200, json: async () => (u.endsWith('/links') ? { url: 'https://pagar.test/' + b.order_nsu } : resp) }; };
  const cartas = [], correio = new Correio({ env: { RESEND_API_KEY: 'x', EMAIL_FROM: 'EchoStream <a@b.test>' }, buscar: async (u, o) => { cartas.push(JSON.parse(o.body)); return { ok: true }; } });
  const pasta = pastaNova(), cl = new Clientes({ pasta, pagar: new InfinitePay({ env: { INFINITEPAY_HANDLE: '$teste' }, buscar }), correio, base: 'https://x.test' }), novo = (email, y) => cl.criar({ nome: 'Ana', email, senha: 'senha-boa-1', aceito: true, ...y });
  await assert.rejects(novo('ruim'), /e-mail/); await assert.rejects(novo('a@b.co', { senha: '123' }), /8 caracteres/); await assert.rejects(novo('a@b.co', { aceito: false }), /termos/);
  const a = await novo('Ana@b.co', { plano: 'cheia' }); assert.equal(cl.limites(a.id), null); await assert.rejects(novo('ana@b.co'), /Já existe/);
  const tk = /confirmar=([a-f0-9]+)/.exec(cartas[0].text)[1]; cl.confirmar(tk); assert.throws(() => cl.confirmar(tk), /venceu/); assert.equal(cl.limites(a.id).robos, TESTE.robos);
  assert.equal(await cl.entrar('ana@b.co', 'errada123'), null); assert.equal(await cl.entrar(' ANA@b.co ', 'senha-boa-1'), a); assert.doesNotMatch(readFileSync(join(pasta, 'clientes.json'), 'utf8'), /senha-boa-1/);
  // pagar: valor vem do servidor, aviso falso ou de menos nao libera, repetido nao soma
  await assert.rejects(cl.assinatura(a, { fazer: 'pagar', valor: 100 }), /valor agora/); const v = proxima(a).valor; assert.equal(v, PLANOS.cheia.mensal);
  const { url } = await cl.assinatura(a, { fazer: 'pagar', valor: v }), nsu = url.split('/').pop(), av = { nsu, transacao: 't1', slug: 's1' }; assert.equal(pedidos[0][1].items[0].price, v); assert.equal(pedidos[0][1].handle, 'teste');
  resp = { success: true, paid: false, amount: v }; assert.equal(await cl.confirmarPagamento(av), false); resp = { success: true, paid: true, amount: v - 1 }; assert.equal(await cl.confirmarPagamento(av), false); assert.equal(await cl.confirmarPagamento({ ...av, nsu: 'outro' }), false); assert.equal(a.pagoAte, null);
  resp = { success: true, paid: true, amount: v }; assert.equal(await cl.confirmarPagamento(av, 'outrapessoa'), false); assert.deepEqual(await Promise.all([cl.confirmarPagamento(av), cl.confirmarPagamento(av)]), [true, true]);
  const fim = a.pagoAte; assert.ok(fim > Date.now() + 30 * DIA); assert.equal(await cl.confirmarPagamento(av), true); assert.equal(a.pagoAte, fim); assert.equal(cl.limites(a.id).robos, PLANOS.cheia.robos);
  // indicado paga menos; quem indicou ganha depois do prazo
  const b = await novo('bia@b.co', { indicacao: a.codigo }); cl.confirmar(/confirmar=([a-f0-9]+)/.exec(cartas.at(-1).text)[1]); const vb = proxima(b).valor; assert.equal(vb, Math.round(PLANOS.ensaio.mensal * .9));
  const ub = (await cl.assinatura(b, { fazer: 'pagar', valor: vb })).url.split('/').pop(); resp.amount = vb; assert.equal(await cl.confirmarPagamento({ nsu: ub, transacao: 't1', slug: 's' }), false); assert.equal(await cl.confirmarPagamento({ nsu: ub, transacao: 't2', slug: 's' }), true); assert.equal(proxima(b).pct, 0);
  await cl.girar(Date.now() + 2 * DIA); assert.equal(a.pagoAte, fim); await cl.girar(Date.now() + 10 * DIA); assert.ok(a.pagoAte > fim); const g = a.pagoAte; await cl.girar(Date.now() + 11 * DIA); assert.equal(a.pagoAte, g);
  // cupom e cancelamento com devolucao
  cl.porCupom({ codigo: 'live50', pct: 50, meses: 1 }); await cl.assinatura(b, { fazer: 'cupom', codigo: 'LIVE50' }); assert.equal(proxima(b).valor, Math.round(PLANOS.ensaio.mensal / 2)); await assert.rejects(cl.assinatura(b, { fazer: 'cupom', codigo: 'live50' }), /já usou/);
  await assert.rejects(cl.assinatura(a, { fazer: 'cancelar', devolver: 0 }), /devolver agora/); const k = await cl.assinatura(a, { fazer: 'cancelar', devolver: v }); assert.match(k.protocolo, /^ES/); assert.equal(cl.limites(a.id), null); assert.equal(cl.equipe().devolver[0].valor, v); cl.devolvido(k); assert.equal(cl.equipe().devolver.length, 0);
  assert.equal(cl.rede('google', '9', 'x@y.co', {}), null); assert.ok(cl.rede('google', '9', 'x@y.co', { aceito: true })); assert.equal(new Clientes({ pasta, correio }).lista.length, 3);
});
test('vendas: cadastro na web, painel do cliente, bloqueios e equipe', async () => {
  const pt = P + 7, base = `http://127.0.0.1:${pt}`, env = { ...process.env, PORTA: String(pt), PORTA_EXEMPLO: String(P + 8), PASTA_DADOS: pastaNova(), VENDAS: '1', SENHA_PAINEL: 'senha-de-teste-123', INFINITEPAY_HANDLE: '', RESEND_API_KEY: '' };
  const falta = fork('./src/servidor.js', { env: { ...env, CHAVE_DADOS: 'curta' }, silent: true }); assert.equal(await new Promise((r) => falta.on('exit', r)), 1);
  const s = fork('./src/servidor.js', { env: { ...env, CHAVE_DADOS: 'k'.repeat(40), EMPRESA_NOME: 'Teste', EMPRESA_DOC: '00.000.000/0001-00', EMPRESA_EMAIL: 'a@b.test' }, silent: true }); let err = ''; s.stderr.on('data', (x) => { err += x; });
  try {
    await new Promise((r) => s.stdout.on('data', (x) => String(x).includes('Simulador') && r()));
    const post = (u, b, h) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }), get = (u, h) => fetch(base + u, { headers: h });
    const cria = async (e) => { const r = await post('/cadastro', { nome: 'Ana', email: e, senha: 'senha-boa-1', aceito: true }); assert.equal(r.status, 200, await r.clone().text()); return { cookie: r.headers.get('set-cookie').split(';')[0] }; };
    const a = await cria('ana@b.co'), b = await cria('bia@b.co'), eq = { cookie: (await post('/entrar', { senha: 'senha-de-teste-123' })).headers.get('set-cookie').split(';')[0] };
    const ea = await (await get('/estado', a)).json(); assert.equal(ea.assinatura.situacao.tipo, 'teste'); assert.equal(ea.plano.robos, TESTE.robos); assert.deepEqual(ea.pessoas, []);
    for (const u of ['/pessoa/liberar', '/pronta/criar', '/equipe/clientes', '/equipe/dias', '/equipe/cupom']) assert.equal((await post(u, { tipo: 'twitch', valor: 'x' }, a)).status, 404, u);
    assert.equal((await post('/ligar', { url: 'http://127.0.0.1:' + (P + 8), canal: 'teste', chave: 'x' }, a)).status, 400); assert.equal((await post('/ligar', { exemplo: true }, a)).status, 200); assert.equal((await post('/pedido/criar', { tipo: 'views', qtd: 51, entrega: 1, minutos: 5 }, a)).status, 400);
    const { extra: chave } = await (await post('/api/nova', {}, a)).json(), h = { authorization: 'Bearer ' + chave }; assert.equal((await post('/api/v1/pedidos', { tipo: 'views', qtd: 20, entrega: 1, minutos: 5 }, h)).status, 201); assert.equal((await get('/api/v1/estado', { authorization: 'Bearer x' })).status, 401);
    await espera(2500); assert.ok((await (await get('/api/v1/estado', h)).json()).ativos >= 19 || (await (await get('/estado', a)).json()).pedidos.length === 1); assert.equal((await (await get('/estado', b)).json()).pedidos.length, 0);
    const { extra: deck } = await (await post('/deck', {}, a)).json(); assert.match(deck, /^[a-z0-9]+\.1\.[a-f0-9]{48}$/); assert.equal((await get(`/botao/${deck}/viewbot?qtd=5`)).status, 200);
    assert.match(await (await get('/relatorio.csv', a)).text(), /;/); assert.equal((await post('/assinatura', { fazer: 'pagar', valor: 3900 }, a)).status, 503); assert.equal((await post('/pagamento/aviso', { order_nsu: 'x', transaction_nsu: 'y', invoice_slug: 'z' })).status, 400);
    const l = await (await post('/equipe/clientes', {}, eq)).json(); assert.equal(l.extra.clientes.length, 2); assert.equal((await post('/equipe/dias', { id: l.extra.clientes[0].id, dias: 30 }, eq)).status, 200);
    assert.equal((await post('/assinatura', { fazer: 'cancelar', devolver: 0 }, a)).status, 200); assert.equal((await post('/entrar', { email: 'ana@b.co', senha: 'senha-boa-1' })).status, 200); assert.equal((await post('/entrar', { email: 'ana@b.co', senha: 'errada-1' })).status, 422);
    for (const u of ['/ferramentas', '/integrar', '/termos', '/tela', '/INTEGRAR.md', '/planos.js']) assert.equal((await get(u)).status, 200, u); assert.equal((await (await get('/entrada')).json()).vendas, true);
    const disco = readFileSync(join(env.PASTA_DADOS, 'clientes.json'), 'utf8'); assert.match(disco, /^v1:/);
  } catch (e) { e.message += '\n' + err; throw e; } finally { s.kill(); }
});
