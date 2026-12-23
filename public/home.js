// Home da EchoStream: chats de demonstracao, abas dos robos e plateia.
import { COMPARAR, ORDEM, PLANOS, preco, reais } from './planos.js';
const $ = (i) => document.getElementById(i), calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
const FALAS = [['bia_plays', 'cheguei agora, o que rolou?'], ['teteu011', '@bia_plays perdeu a melhor parte kkkk'], ['nandazera', 'boa noite chat'], ['caio_cs', 'tá travando pra mais alguém?'], ['duda.tv', 'aqui tá liso'], ['rafadograu', 'CLIPA CLIPA'], ['larilol', 'primeira vez aqui, já segui'], ['gui777', 'que horas ele costuma abrir live?'], ['mari_fps', 'quase sempre umas 20h'], ['zecaplays', 'que música é essa?'], ['ju.ferraz', 'essa foi por pouco'], ['tonho_ttv', 'kkkkkkk eu não acredito'], ['luamaria', 'joga a próxima com a gente'], ['pedrocs', 'gg']];
const CORES = ['#a78bfa', '#22d3ee', '#e879f9', '#34d399'], TEMA = ['var(--lavanda)', 'var(--ciano)', 'var(--magenta)', 'var(--ok)'];
const fala = (i, cores = TEMA) => { const [n, t] = FALAS[i % FALAS.length], p = el('p'), b = el('b', n + ' '); b.style.color = cores[i % 4]; p.append(b, t); return p; };

function chat(caixa, cores, inicio) {
  let i = inicio; const novo = () => { caixa.append(fala(i++, cores)); while (caixa.children.length > 11) caixa.firstChild.remove(); };
  for (let k = 0; k < 8; k++) novo();
  if (!calmo) setInterval(() => { if (!document.hidden) novo(); }, 1900);
}
chat($('c1'), CORES, 0); chat($('c2'), TEMA, 5);
let v = calmo ? 1248 : 0; const views = () => { $('v1').textContent = v.toLocaleString('pt-BR'); }; views();
if (!calmo) { const sobe = setInterval(() => { v = Math.min(1248, v + 26); views(); if (v === 1248) { clearInterval(sobe); setInterval(() => { v += Math.round(Math.random() * 6 - 3); views(); }, 2500); } }, 40); }
for (const [id, ini] of [['f1', 0], ['f2', 7]]) for (let volta = 0; volta < 2; volta++) for (let i = 0; i < FALAS.length; i++) { const p = fala(i + ini); if (volta) p.setAttribute('aria-hidden', 'true'); $(id).append(p); }

function lugares(caixa, total, cheios, falando = 0.2) { caixa.replaceChildren(...Array.from({ length: total }, (_, i) => el('i', null, i < cheios ? ((i * 7) % 10 < falando * 10 ? 'f' : 'v') : ''))); }
const quadro = (...f) => { const d = el('div', null, 'palco'); d.append(...f); return d; };
const linha = (a, b) => { const d = el('div', null, 'entre'); d.append(a, b); return d; };
const video = (nome, n) => { const x = el('div', null, 'vd'); x.append(document.createElement('es-marca')); return quadro(x, linha(el('b', nome), el('span', n + ' views', 's'))); };
const cartao = (n, t, c, eu) => { const p = el('p', null, 'cr' + (eu ? ' eu' : '')), b = el('b', n + ' '); b.style.color = c; p.append(b, t); return p; };
const ROBOS = [
  ['Viewbot', 'Views na sua live', 'Os robôs entram na live e ficam assistindo, sem escrever. Você vê se o contador do site acompanha.', ['Chegam no ritmo que você escolher', 'Mude a quantidade com a live rolando', 'Esperam a live começar', 'Param quando a live acaba', 'Entram todos juntos em uma raid', 'Medem atraso e queda de conexão'], () => { const l = el('div', null, 'lug'); lugares(l, 128, 0); [...l.children].forEach((x, i) => setTimeout(() => { if (i < 104) x.className = 'v'; }, calmo ? 0 : i * 9)); return quadro(linha(el('b', '104', 'num gr'), el('span', 'de 128 lugares', 's')), l); }],
  ['Chatbot', 'Um chat que não para', 'Cada robô tem um jeito de falar. Eles puxam assunto, respondem uns aos outros e reagem ao que acontece.', ['Falas prontas em português', 'Ou a sua própria lista', 'Três ritmos de conversa', 'Explosão de mensagens', 'Fale como qualquer robô', 'Respondem quem escreve de verdade'], () => quadro(...[0, 1, 3, 4, 5].map((i) => { const p = fala(i); p.className = 'cr'; return p; }))],
  ['Chatbot com IA', 'Comentam o que está rolando', 'A IA lê o chat, usa o tema da live e vê a tela quando a plataforma envia a imagem. Aí cria falas novas na hora.', ['Plano grátis do Gemini', 'Vê a imagem da live', 'Responde as pessoas pelo nome', 'Você conta o que está rolando', 'Escolha o clima do chat', 'Volta às falas prontas se o limite acabar'], () => quadro(cartao('Na tela:', 'placar 12 a 12, última rodada', 'var(--suave)'), cartao('caio_cs', 'última rodada, meu coração não aguenta', 'var(--ciano)', 1), cartao('juno.lee', 'que mapa é esse?', 'var(--magenta)'), cartao('mari_fps', '@juno.lee mirage, tá empatado', 'var(--lavanda)', 1))],
  ['Followbot', 'Seguidores um a um', 'Os robôs seguem o canal aos poucos. Serve para testar o alerta, o contador e o chat só para seguidores.', ['Quantidade e tempo à sua escolha', 'Contas de teste próprias', 'Porcentagem que aceita seguir', 'Testa o chat só para seguidores'], () => quadro(...['nandazera', 'teteu011', 'duda.tv', 'larilol'].map((n, i) => cartao(n, 'seguiu o canal', TEMA[i])))],
  ['Clipbot', 'Views em um clipe', 'Cole o link do clipe e escolha quantos robôs vão assistir.', ['Clipe novo ou antigo', 'Uma view por robô', 'Avisa se o clipe não existir', 'Entrega aos poucos'], () => video('clutch 1 contra 3', '340')],
  ['Vodbot', 'Views na gravação', 'O mesmo para lives gravadas: cole o link do vídeo e os robôs assistem.', ['Gravações e vídeos enviados', 'Uma view por robô', 'Avisa se o vídeo não existir', 'Entrega aos poucos'], () => video('Live de terça, completa', '1.120')],
  ['Pollbot', 'Votos na enquete', 'O painel busca a enquete aberta e você diz quantos votos cada opção recebe.', ['Mostra os votos de agora', 'Votos por opção', 'Um voto por robô', 'Avisa se a enquete fechar'], () => quadro(...[['CS2', 64], ['Valorant', 27], ['Só conversa', 9]].map(([n, p]) => { const d = el('div'), b = el('div', null, 'br'), i = el('i'); i.style.width = p + '%'; b.append(i); d.append(linha(el('b', n), el('span', p + '%')), b); return d; }))],
  ['Stream Deck', 'Controle por botões', 'Cada botão do aparelho vira um pedido. Sem o aparelho, a aba Deck faz o mesmo no celular.', ['Um link secreto por botão', 'Troque os links quando quiser', 'Raid e explosão em um toque', 'Botão para parar tudo'], () => { const d = el('div', null, 'dk'); [['Viewbot'], ['Chatbot'], ['IA'], ['Follow'], ['Raid', '#e879f9'], ['Explosão', '#22d3ee'], ['Reagir', '#22d3ee'], ['Parar', '#fb7185']].forEach(([n, c]) => { const s = el('span', n); if (c) s.style.setProperty('--c', c); d.append(s); }); return quadro(d); }],
];
const abas = document.querySelector('.abas');
function abrir(i, foco) {
  const [, titulo, texto, itens, cena] = ROBOS[i], d = el('div'), ul = el('ul'); ul.append(...itens.map((x) => el('li', x)));
  const a = el('a', 'Usar no painel', 'bq p'); a.href = '/painel'; vestir(a);
  d.append(el('h3', titulo), el('p', texto, 'it'), ul, a); $('pr').replaceChildren(d, cena()); $('pr').setAttribute('aria-labelledby', 'aba' + i);
  [...abas.children].forEach((b, k) => { b.setAttribute('aria-selected', k === i); b.tabIndex = k === i ? 0 : -1; });
  if (foco) { const b = abas.children[i]; b.focus({ preventScroll: true }); abas.scrollTo({ left: b.offsetLeft - 20, behavior: calmo ? 'auto' : 'smooth' }); }
}
ROBOS.forEach(([n], i) => { const b = el('button', n); b.id = 'aba' + i; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'pr'); b.onclick = () => abrir(i, true); abas.append(b); });
abas.onkeydown = (e) => { const p = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (p) { e.preventDefault(); abrir(([...abas.children].indexOf(document.activeElement) + p + ROBOS.length) % ROBOS.length, true); } };
abrir(0);
const regua = () => { $('rv').textContent = $('rg').value; lugares($('lg'), 48, Math.ceil($('rg').value / 440 * 48)); }; $('rg').oninput = regua; regua();
const topo = () => $('topo').classList.toggle('on', scrollY > 12); addEventListener('scroll', topo, { passive: true }); topo();

// precos
function precos(per) {
  document.querySelectorAll('[data-per]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.per === per));
  $('pls').replaceChildren(...ORDEM.map((id) => {
    const p = PLANOS[id], a = el('article', null, 'kit' + (id === 'cheia' ? ' d' : '')), g = el('p', reais(per === 'anual' ? Math.round(preco(id, 'anual') / 12) : p.mensal), 'num gr'), dl = el('dl'), n = (v) => v.toLocaleString('pt-BR');
    for (const [k, v] of [['Robôs ao mesmo tempo', n(p.robos)], ['No chat', n(p.chat)], ['Canais', p.canais], ['Seguidores, clipes e votos', n(p.acoes) + ' por dia']]) { const d = el('div'); d.append(el('dt', k), el('dd', v)); dl.append(d); }
    const l = el('a', 'Começar no ' + p.nome, 'bq m'); l.href = `/painel?plano=${id}&periodo=${per}`; vestir(l);
    a.append(el('h3', p.nome), el('p', p.para + '.', 's'), g, el('p', per === 'anual' ? `por mês, ${reais(preco(id, 'anual'))} no ano` : 'por mês', 's'), dl, l); return a;
  }));
}
document.querySelectorAll('[data-per]').forEach((b) => { b.onclick = () => precos(b.dataset.per); }); precos('mensal');
{ const tr = (...c) => { const t = el('tr'); t.append(...c); return t; }, cel = (v, s) => { const t = el('td'); t.append(el('b', v), el('small', s)); return t; };
  $('tc').append(tr(el('th', 'Plano'), el('th', 'EchoStream'), el('th', 'viewbot.tv'), el('th', 'stream-promotion')), ...COMPARAR.map(({ plano: id, outros }) => tr(el('td', PLANOS[id].nome), cel(reais(PLANOS[id].mensal), `${PLANOS[id].robos.toLocaleString('pt-BR')} robôs, ${PLANOS[id].chat} no chat`), ...outros.map(([d, v]) => cel(reais(v), d.split(', ')[1]))))); }
const fechado = () => { $('abre').hidden = false; $('nota').textContent = '3 dias grátis, sem cartão. As vendas abrem em breve.'; };
fetch('/entrada').then((r) => r.json()).then((e) => { if (!e.vendas) fechado(); if (e.suporte) { $('sup').hidden = false; $('sup').firstElementChild.href = e.suporte; } }).catch(fechado);
