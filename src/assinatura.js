// Contas da mensalidade: quanto cobrar, ate quando vale e quanto devolver. So calculo, sem rede. Mesmas regras do Mesai.
import { BONUS_DIAS, INDICADO_PCT, MESES_NO_ANO, ORDEM, PLANOS, TESTE, preco } from '../public/planos.js';
export const DIA = 864e5, DIAS_AVISO = 5, DIAS_TOLERANCIA = 3, DIAS_ARREPENDER = 7, DIAS_PRECO = 3;

export function somaMeses(ms, n) { // 31/01 + 1 mes = 28/02
  const d = new Date(ms), dia = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  d.setUTCDate(Math.min(dia, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.getTime();
}
const dias = (ms) => Math.max(1, Math.ceil(ms / DIA));

export function situacao(c, agora = Date.now()) {
  if (c.cancelaEm) return agora < c.cancelaEm ? { tipo: 'cancelada', ate: c.cancelaEm } : { tipo: 'bloqueada', ate: c.cancelaEm, cancelou: true };
  if (!c.pagoAte) return c.testeAte && agora < c.testeAte ? { tipo: 'teste', ate: c.testeAte, dias: dias(c.testeAte - agora) } : { tipo: 'bloqueada', ate: c.testeAte || null, nuncaPagou: true };
  if (agora < c.pagoAte - DIAS_AVISO * DIA) return { tipo: 'ativa', ate: c.pagoAte };
  if (agora < c.pagoAte) return { tipo: 'vencendo', ate: c.pagoAte, dias: dias(c.pagoAte - agora) };
  const trava = c.pagoAte + DIAS_TOLERANCIA * DIA;
  return agora < trava ? { tipo: 'atrasada', ate: c.pagoAte, trava, dias: dias(trava - agora) } : { tipo: 'bloqueada', ate: c.pagoAte };
}
export function limitesDe(c, agora = Date.now()) {
  const s = situacao(c, agora); if (s.tipo === 'bloqueada') return null;
  return c.pagoAte ? PLANOS[c.plano] : TESTE;
}
const pagoCorrendo = (c, agora) => !!c.pagoAte && c.pagoAte > agora;
const pagas = (c) => c.cobrancas.filter((x) => x.status === 'paga' && !x.devolvida);
const base = (c, agora) => Math.max(agora, c.pagoAte || c.testeAte || 0);
const anualCorrendo = (c, agora) => pagoCorrendo(c, agora) && pagas(c).some((x) => x.meses === 12 && x.ate > agora);

// Proxima mensalidade. O desconto de cupom ou indicacao vale so no mensal.
export function proxima(c) {
  const plano = c.proximoPlano || c.plano, cheio = preco(plano, c.periodo), nome = PLANOS[plano].nome;
  const pct = c.periodo !== 'mensal' ? 0 : c.cupom?.restam > 0 ? c.cupom.pct : c.indicadoPor && !c.cobrancas.some((x) => x.status === 'paga') ? INDICADO_PCT : 0;
  return { tipo: 'mensalidade', plano, meses: c.periodo === 'anual' ? 12 : 1, cheio, pct, valor: Math.max(100, Math.round(cheio * (1 - pct / 100))), descricao: `EchoStream, plano ${nome}, ${c.periodo === 'anual' ? '12 meses' : '1 mês'}${pct ? ` com ${pct}% de desconto` : ''}` };
}
// Subir de plano no meio do periodo: paga so a diferenca dos dias que faltam.
export function subida(c, plano, agora = Date.now()) {
  if (!pagoCorrendo(c, agora) || !pagas(c).length) return { tipo: 'subida', plano, meses: 0, valor: 0 };
  const d = dias(c.pagoAte - agora), dif = PLANOS[plano].mensal - PLANOS[c.plano].mensal;
  const porAno = anualCorrendo(c, agora) ? MESES_NO_ANO : 12, valor = Math.max(100, Math.round(dif * porAno * d / 365));
  return { tipo: 'subida', plano, meses: 0, cheio: valor, valor, descricao: `EchoStream, mudança para o plano ${PLANOS[plano].nome}` };
}
// O que sobrou do mensal ja pago, em dinheiro e em tempo.
function sobra(c, agora) {
  let cents = 0, ms = 0;
  for (const x of pagas(c)) { if (x.meses === 12 || !x.ate || x.ate <= agora) continue; const falta = x.ate - Math.max(agora, x.de); cents += Math.floor(x.valor * Math.min(1, falta / (x.ate - x.de))); if (x.meses) ms += falta; }
  return { cents, ms };
}
export function anual(c, plano, agora = Date.now()) {
  const s = sobra(c, agora), cheio = preco(plano, 'anual'), credito = Math.min(s.cents, cheio - 100);
  return { tipo: 'anual', plano, meses: 12, cheio, credito, valor: cheio - credito, descricao: `EchoStream, plano ${PLANOS[plano].nome}, 12 meses${credito ? ', com o que sobrou do mensal já descontado' : ''}` };
}
// Um pagamento confirmado muda o cliente. O link da InfinitePay nao vence: link antigo que nao cobre o preco de hoje vira dias.
export function aplicar(c, x, agora = Date.now()) {
  const velho = agora - x.criadaEm > DIAS_PRECO * DIA, voltou = situacao(c, agora).tipo === 'bloqueada' || !!c.cancelaEm;
  const emDias = (plano, meses) => { const de = base(c, agora), n = Math.max(1, Math.floor((meses === 12 ? 365 : 30) * x.valor / preco(plano, meses === 12 ? 'anual' : 'mensal'))); x.de = de; x.ate = de + n * DIA; x.meses = 1; c.pagoAte = x.ate; };
  if (x.tipo === 'subida') {
    if (pagoCorrendo(c, agora) && ORDEM.indexOf(x.plano) > ORDEM.indexOf(c.plano) && x.valor >= subida(c, x.plano, agora).valor * .9) { x.de = agora; x.ate = c.pagoAte; c.plano = x.plano; c.proximoPlano = null; }
    else emDias(c.plano, 1);
  } else if (x.tipo === 'anual') {
    const s = sobra(c, agora);
    if (x.valor + s.cents + (velho ? 0 : preco(x.plano, 'mensal') * .2) < preco(x.plano, 'anual')) emDias(x.plano, 12);
    else { const b = base(c, agora); for (const y of pagas(c)) if (y !== x && y.meses !== 12 && y.ate > agora) { y.ate = agora; if (y.de > agora) y.de = agora; } x.de = Math.max(agora, b - s.ms); x.ate = somaMeses(x.de, 12); c.pagoAte = x.ate; }
    c.plano = x.plano; c.periodo = 'anual'; c.proximoPlano = null; c.cupom = null;
  } else {
    if (velho && x.valor < preco(x.plano, x.meses === 12 ? 'anual' : 'mensal') && !(x.pct && c.cupom?.restam)) emDias(x.plano, x.meses);
    else { x.de = base(c, agora); x.ate = somaMeses(x.de, x.meses); c.pagoAte = x.ate; }
    // Pagou adiantado com descida marcada: o plano novo so comeca quando o periodo atual acabar.
    if (x.plano !== c.plano) { if (x.de > agora + DIA && ORDEM.indexOf(x.plano) < ORDEM.indexOf(c.plano) && pagas(c).some((y) => y !== x && y.ate > agora)) c.trocaEm = { plano: x.plano, em: x.de }; else c.plano = x.plano; c.proximoPlano = null; }
    if (x.pct && c.cupom?.restam > 0 && --c.cupom.restam === 0) c.cupom = null;
  }
  if (voltou) c.cancelaEm = null;
}
// O que acontece se cancelar agora. Primeiros 7 dias: tudo de volta. Mensal: usa ate o fim. Anual: volta o que nao usou.
export function cotarCancelamento(c, agora = Date.now()) {
  const s = situacao(c, agora); if (c.cancelaEm || s.tipo === 'bloqueada') return null;
  if (!c.pagoAte) return { tipo: 'teste', ate: s.ate, devolver: 0 };
  const l = pagas(c), nunca = !c.cancelamentos.some((k) => k.devolver && !k.desfeito), pago = (x) => x.valor;
  if (l.length && nunca && agora - Math.min(...l.map((x) => x.pagaEm)) <= (DIAS_ARREPENDER + 1) * DIA) return { tipo: 'arrependimento', ate: agora, devolver: l.reduce((t, x) => t + pago(x), 0) };
  let devolver = 0, ate = c.pagoAte; const um = l.find((x) => x.meses === 12 && x.ate > agora);
  if (um) {
    let usados = 0; while (usados < 12 && somaMeses(um.de, usados) <= agora) usados++;
    const total = um.valor + (um.credito || 0); devolver = Math.max(0, um.valor + (um.credito || 0) - Math.round(usados * total / MESES_NO_ANO)); if (devolver) ate = Math.max(agora, somaMeses(um.de, usados));
  }
  return { tipo: um ? 'anual' : 'mensal', ate: Math.max(agora, ate), devolver };
}
export { BONUS_DIAS };
