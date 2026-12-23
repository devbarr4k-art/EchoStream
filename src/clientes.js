// Clientes: cadastro, login com senha, assinatura, cupons e indicacao.
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { PLANOS, TESTE, ORDEM, BONUS_DIAS, reais } from '../public/planos.js';
import { Aviso } from './acesso.js';
import { gravarArquivo, lerArquivo } from './cofre.js';
import { DIA, anual, aplicar, cotarCancelamento, limitesDe, proxima, situacao, subida } from './assinatura.js';

const scrypt = promisify(scryptCb), hash = (t) => createHash('sha256').update(t).digest('hex');
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const misturar = async (senha, sal) => (await scrypt(senha.normalize('NFKC'), sal, 32, SCRYPT)).toString('hex');
export const VERSAO_TERMOS = '2026-12-23';
const data = (ms) => new Date(ms).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

export class Clientes {
  constructor({ pasta, pagar, correio, base }) {
    Object.assign(this, { arq: join(pasta, 'clientes.json'), pagar, correio, base }); const d = lerArquivo(this.arq) || {};
    this.lista = d.lista || []; this.cupons = d.cupons || []; this.tokens = new Map(); this.indice = new Map(this.lista.map((c) => [c.id, c]));
  }
  gravar() { gravarArquivo(this.arq, { lista: this.lista, cupons: this.cupons }); }
  por(id) { return this.indice.get(id); }
  limites(id) { const c = this.por(id); if (!c || !c.confirmado) return null; if (c.trocaEm && Date.now() >= c.trocaEm.em) { c.plano = c.trocaEm.plano; c.trocaEm = null; this.gravar(); } return limitesDe(c); }

  // --- cadastro
  novo(x, { plano, periodo, indicacao } = {}) {
    if (this.lista.length >= 20000) throw new Aviso('Não estamos aceitando novos cadastros agora.', 503);
    const quem = indicacao && this.lista.find((c) => c.codigo === String(indicacao).toLowerCase());
    const c = { id: randomBytes(8).toString('hex'), codigo: randomBytes(4).toString('hex'), criadoEm: Date.now(), confirmado: false, plano: PLANOS[plano] ? plano : 'ensaio', periodo: periodo === 'anual' ? 'anual' : 'mensal', proximoPlano: null, testeAte: null, pagoAte: null, cancelaEm: null, cupom: null, indicadoPor: quem?.id || null, cobrancas: [], cancelamentos: [], termos: { versao: VERSAO_TERMOS, em: Date.now() }, ...x };
    this.lista.push(c); this.indice.set(c.id, c); return c;
  }
  liberar(c) { if (c.confirmado) return; c.confirmado = true; c.testeAte = Date.now() + TESTE.dias * DIA; }
  async criar({ nome, email, senha, aceito, plano, periodo, indicacao }) {
    nome = String(nome || '').trim().slice(0, 60); email = String(email || '').trim().toLowerCase(); senha = String(senha || '');
    if (!nome) throw new Aviso('Preencha o seu nome.'); if (email.length > 200 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Aviso('Confira o e-mail.');
    if (senha.length < 8 || senha.length > 200) throw new Aviso('A senha precisa de 8 caracteres ou mais.'); if (!aceito) throw new Aviso('Para criar a conta, aceite os termos de uso.');
    const sal = randomBytes(16).toString('hex'), resumo = await misturar(senha, sal);
    if (this.lista.some((c) => c.tipo === 'email' && c.valor === email)) throw new Aviso('Já existe uma conta com esse e-mail. Entre ou troque a senha.');
    const c = this.novo({ tipo: 'email', valor: email, email, nome, sal, senha: resumo }, { plano, periodo, indicacao });
    if (this.correio.ligado()) await this.mandarConfirmacao(c).catch((e) => console.error('[correio]', e.message)); else this.liberar(c);
    this.gravar(); return c;
  }
  // Google e Twitch ja confirmam a pessoa. A conta e presa ao numero dela, nunca juntada pelo e-mail.
  rede(tipo, id, valor, extra) {
    let c = this.lista.find((x) => x.tipo === tipo && x.rede === id); if (c) return c;
    if (!extra?.aceito) return null; c = this.novo({ tipo, rede: id, valor, email: tipo === 'google' ? valor : null, nome: valor.split('@')[0] }, extra); this.liberar(c); this.gravar(); return c;
  }
  async entrar(email, senha) {
    email = String(email || '').trim().toLowerCase(); const c = this.lista.find((x) => x.tipo === 'email' && x.valor === email);
    const r = await misturar(String(senha || '').slice(0, 200), c?.sal || 'ninguem'); // mesmo tempo exista ou nao
    return c && timingSafeEqual(Buffer.from(r, 'hex'), Buffer.from(c.senha, 'hex')) ? c : null;
  }
  // --- links por e-mail (uma vez so, aqui fica o resumo)
  token(c, para, horas) { for (const [k, v] of this.tokens) if (v.ate < Date.now() || (v.id === c.id && v.para === para)) this.tokens.delete(k); const t = randomBytes(32).toString('hex'); this.tokens.set(hash(t), { id: c.id, para, ate: Date.now() + horas * 36e5 }); return t; }
  usar(t, para) { const k = hash(String(t || '')), v = this.tokens.get(k); if (!v || v.para !== para || v.ate < Date.now()) throw new Aviso('Esse link venceu ou já foi usado. Peça outro.'); this.tokens.delete(k); return this.por(v.id); }
  mandarConfirmacao(c) { return this.correio.enviar(c.email, { assunto: 'Confirme o seu e-mail', texto: [`Oi, ${c.nome}. Falta só confirmar o e-mail para começar os ${TESTE.dias} dias grátis.`, 'O link vale por 24 horas. Se não foi você, ignore esta mensagem.'], botao: { nome: 'Confirmar e-mail', url: `${this.base}/painel#confirmar=${this.token(c, 'confirmar', 24)}` } }); }
  confirmar(t) { const c = this.usar(t, 'confirmar'); this.liberar(c); this.gravar(); return c; }
  async esqueci(email) {
    if (!this.correio.ligado()) throw new Aviso('A troca de senha por e-mail ainda não está ligada. Fale com o suporte.', 503);
    const c = this.lista.find((x) => x.tipo === 'email' && x.valor === String(email || '').trim().toLowerCase()); if (!c) return; // nao conta se existe
    this.correio.enviar(c.email, { assunto: 'Troque a sua senha', texto: ['Use o botão para escolher uma senha nova. O link vale por 1 hora.', 'Se não foi você, ignore esta mensagem.'], botao: { nome: 'Trocar senha', url: `${this.base}/painel#trocar=${this.token(c, 'senha', 1)}` } }).catch((e) => console.error('[correio]', e.message));
  }
  async trocarSenha(t, senha) {
    senha = String(senha || ''); if (senha.length < 8 || senha.length > 200) throw new Aviso('A senha precisa de 8 caracteres ou mais.');
    const c = this.usar(t, 'senha'); c.sal = randomBytes(16).toString('hex'); c.senha = await misturar(senha, c.sal); this.liberar(c); this.gravar(); return c;
  }

  // --- assinatura
  resumo(c) {
    const s = situacao(c), agora = Date.now();
    return { nome: c.nome, conta: c.valor, confirmado: c.confirmado, plano: c.plano, periodo: c.periodo, proximoPlano: c.proximoPlano || c.trocaEm?.plano || null, situacao: s, limites: limitesDe(c), proxima: proxima(c), codigo: c.codigo, cupom: c.cupom, ligado: !!this.pagar.tag(), pagou: !!c.pagoAte,
      indicados: this.lista.filter((x) => x.indicadoPor === c.id).length, subidas: Object.fromEntries(ORDEM.filter((p) => ORDEM.indexOf(p) > ORDEM.indexOf(c.plano)).map((p) => [p, subida(c, p, agora).valor])), anual: Object.fromEntries(ORDEM.map((p) => { const a = anual(c, p, agora); return [p, { valor: a.valor, credito: a.credito }]; })), jaAnual: c.periodo === 'anual' && !!c.pagoAte && c.pagoAte > agora && c.cobrancas.some((x) => x.meses === 12 && x.ate > agora && !x.devolvida),
      cancelar: cotarCancelamento(c), podeVoltar: !!c.cancelaEm && c.cancelaEm > agora && !c.cancelamentos.at(-1)?.devolver,
      cobrancas: c.cobrancas.filter((x) => x.status === 'paga').map((x) => ({ em: x.pagaEm, descricao: x.descricao, valor: x.valor, recibo: x.recibo, devolvida: !!x.devolvida })).reverse() };
  }
  async cobrar(c, q) {
    const agora = Date.now(), igual = c.cobrancas.find((x) => x.status === 'aberta' && x.tipo === q.tipo && x.plano === q.plano && x.meses === q.meses && x.valor === q.valor && agora - x.criadaEm < (q.tipo === 'mensalidade' ? 3 : 1) * DIA);
    if (igual) return { url: igual.url };
    const nsu = `echo-${c.id.slice(0, 8)}-${agora.toString(36)}${randomBytes(3).toString('hex')}`;
    const url = await this.pagar.link({ nsu, descricao: q.descricao, valor: q.valor, volta: `${this.base}/painel?pagamento=${nsu}`, aviso: `${this.base}/pagamento/aviso`, nome: c.nome });
    c.cobrancas = c.cobrancas.filter((x) => x.status !== 'aberta' || agora - x.criadaEm < 60 * DIA); c.cobrancas.push({ nsu, status: 'aberta', criadaEm: agora, url, ...q }); this.gravar(); return { url };
  }
  conferirValor(q, esperado) { if (q.valor !== Number(esperado)) throw new Aviso(`O valor agora é ${reais(q.valor)}. Confira e confirme de novo.`, 409); }
  async assinatura(c, b) {
    if (!c.confirmado) throw new Aviso('Confirme o seu e-mail antes.', 403);
    const plano = b.plano && Object.hasOwn(PLANOS, b.plano) ? b.plano : null, correndo = c.pagoAte > Date.now();
    if (b.fazer === 'pagar') { if (c.cancelaEm && c.cancelaEm > Date.now()) throw new Aviso('A assinatura está cancelada. Desfaça o cancelamento antes de pagar.', 409); const q = proxima(c); this.conferirValor(q, b.valor); return this.cobrar(c, q); }
    if (b.fazer === 'cancelar') return this.cancelar(c, b);
    if (b.fazer === 'voltar') { if (!this.resumo(c).podeVoltar) throw new Aviso('Não dá mais para desfazer. Assine de novo.', 409); c.cancelaEm = null; c.cancelamentos.at(-1).desfeito = Date.now(); this.gravar(); return {}; }
    if (b.fazer === 'cupom') return this.usarCupom(c, b.codigo);
    if (c.cancelaEm && c.cancelaEm > Date.now()) throw new Aviso('A assinatura está cancelada. Desfaça o cancelamento para mudar o plano.', 409);
    if (b.fazer === 'periodo') { if (!['mensal', 'anual'].includes(b.periodo)) throw new Aviso('Escolha mensal ou anual.'); if (b.periodo === 'anual' && correndo) throw new Aviso('Para passar para o anual agora, use o botão de pagar o anual.', 409); c.periodo = b.periodo; this.gravar(); return {}; }
    if (!plano) throw new Aviso('Escolha o plano.');
    if (b.fazer === 'anual') { const r = this.resumo(c); if (r.jaAnual) throw new Aviso('O anual já está pago.', 409); const q = anual(c, plano); this.conferirValor(q, b.valor); return this.cobrar(c, q); }
    if (b.fazer === 'plano') {
      if (plano === c.plano) { c.proximoPlano = null; this.gravar(); return {}; }
      if (!correndo) { c.plano = plano; c.proximoPlano = null; this.gravar(); return {}; }
      if (ORDEM.indexOf(plano) < ORDEM.indexOf(c.plano)) { c.proximoPlano = plano; this.gravar(); return {}; } // descer vale na proxima mensalidade
      const q = subida(c, plano); this.conferirValor(q, b.valor); if (q.valor) return this.cobrar(c, q); c.plano = plano; c.proximoPlano = null; this.gravar(); return {};
    }
    throw new Aviso('Ação desconhecida.');
  }
  // Vem do aviso da InfinitePay ou da volta do pagamento. Nos dois casos pergunta para a InfinitePay antes de liberar.
  async confirmarPagamento({ nsu, transacao, slug, recibo }, dono) {
    [nsu, transacao, slug] = [nsu, transacao, slug].map((x) => String(x || '').slice(0, 120)); if (!nsu || !transacao || !slug) return false;
    let c, x; for (c of this.lista) if ((x = c.cobrancas.find((y) => y.nsu === nsu))) break;
    if (!x || (dono && c.id !== dono)) return false; if (x.status === 'paga') return true;
    const usada = () => this.lista.some((y) => y.cobrancas.some((z) => z.transacao === transacao)); if (usada()) return false;
    const r = await this.pagar.conferir({ nsu, transacao, slug });
    if (x.status === 'paga') return true; if (!r.pago || r.valor < x.valor || usada()) return false; // outro aviso pode ter chegado antes
    Object.assign(x, { status: 'paga', transacao, metodo: r.metodo, pagaEm: Date.now(), recibo: /^https:\/\//.test(recibo || '') ? String(recibo).slice(0, 500) : null });
    aplicar(c, x); this.gravar(); return true;
  }
  cancelar(c, b) {
    const q = cotarCancelamento(c); if (!q) throw new Aviso('Não há assinatura para cancelar.', 409);
    if (Number(b.devolver) !== q.devolver) throw new Aviso(`O valor a devolver agora é ${reais(q.devolver)}. Confira e confirme de novo.`, 409);
    const agora = Date.now(), k = { protocolo: 'ES' + randomBytes(4).toString('hex').toUpperCase(), em: agora, tipo: q.tipo, devolver: q.devolver, ate: q.ate, motivo: String(b.motivo || '').slice(0, 300), devolvidoEm: null };
    if (q.devolver) for (const x of c.cobrancas) if (x.status === 'paga' && (q.tipo === 'arrependimento' || (x.meses === 12 && x.ate > agora))) { x.devolvida = true; x.ate = Math.min(x.ate, q.ate); }
    c.cancelaEm = q.ate; if (c.pagoAte && q.devolver) c.pagoAte = q.ate; c.cancelamentos.push(k); this.gravar();
    if (c.email) this.correio.enviar(c.email, { assunto: 'Assinatura cancelada', texto: [`Protocolo ${k.protocolo}.`, q.ate > agora ? `Você ainda usa o painel até ${data(q.ate)}. Depois disso nada mais é cobrado.` : 'O acesso acabou agora e nada mais é cobrado.', ...(q.devolver ? [`Vamos devolver ${reais(q.devolver)} em até 10 dias úteis.`] : [])] }).catch((e) => console.error('[correio]', e.message));
    return { protocolo: k.protocolo, devolver: q.devolver };
  }
  usarCupom(c, codigo) {
    codigo = String(codigo || '').trim().toUpperCase(); const k = this.cupons.find((x) => x.codigo === codigo);
    if (!k || !k.ativo || (k.ate && k.ate < Date.now()) || (k.limite && k.usos >= k.limite)) throw new Aviso('Esse cupom não existe ou já acabou.');
    if ((c.cuponsUsados || []).includes(codigo)) throw new Aviso('Você já usou esse cupom.');
    if (k.dias) { if (c.pagoAte) throw new Aviso('Esse cupom é só para quem ainda não assinou.'); c.testeAte = Math.max(Date.now(), c.testeAte || 0) + k.dias * DIA; }
    else { if (c.cupom?.restam) throw new Aviso('Já tem um cupom valendo na sua conta.'); c.cupom = { codigo, pct: k.pct, restam: k.meses }; }
    c.cuponsUsados = [...(c.cuponsUsados || []), codigo]; k.usos++; this.gravar(); return { cupom: k.dias ? `${k.dias} dias grátis` : `${k.pct}% de desconto` };
  }

  // --- area da equipe
  porCupom({ codigo, pct, meses, dias, limite }) {
    codigo = String(codigo || '').trim().toUpperCase(); if (!/^[A-Z0-9]{3,20}$/.test(codigo)) throw new Aviso('Use de 3 a 20 letras e números no cupom.'); if (this.cupons.some((k) => k.codigo === codigo)) throw new Aviso('Esse cupom já existe.');
    const n = (v, a, b) => { v = Math.round(Number(v) || 0); return v < a ? 0 : Math.min(b, v); }; const k = { codigo, pct: n(pct, 1, 90), meses: n(meses, 1, 12) || 1, dias: n(dias, 1, 60), limite: n(limite, 1, 1e6) || null, usos: 0, ativo: true };
    if (!k.pct === !k.dias) throw new Aviso('Preencha o desconto ou os dias grátis, um dos dois.'); this.cupons.push(k); this.gravar();
  }
  tirarCupom(codigo) { this.cupons = this.cupons.filter((k) => k.codigo !== codigo); this.gravar(); }
  darDias({ id, dias, plano }) { const c = this.por(id); dias = Math.round(Number(dias)); if (!c || !(dias >= 1 && dias <= 400)) throw new Aviso('Informe de 1 a 400 dias.'); if (Object.hasOwn(PLANOS, plano || '')) c.plano = plano; c.confirmado = true; c.cancelaEm = null; c.pagoAte = Math.max(Date.now(), c.pagoAte || 0) + dias * DIA; this.gravar(); }
  devolvido({ protocolo }) { for (const c of this.lista) for (const k of c.cancelamentos) if (k.protocolo === protocolo) k.devolvidoEm = Date.now(); this.gravar(); }
  equipe() {
    return { cupons: this.cupons, devolver: this.lista.flatMap((c) => c.cancelamentos.filter((k) => k.devolver && !k.devolvidoEm && !k.desfeito).map((k) => ({ protocolo: k.protocolo, conta: c.valor, valor: k.devolver, em: k.em }))),
      clientes: this.lista.map((c) => ({ id: c.id, nome: c.nome, conta: c.valor, plano: c.plano, periodo: c.periodo, confirmado: c.confirmado, criadoEm: c.criadoEm, situacao: situacao(c), pago: c.cobrancas.filter((x) => x.status === 'paga' && !x.devolvida).reduce((s, x) => s + x.valor, 0) })).reverse() };
  }
  // De hora em hora: lembretes de vencimento e premio de indicacao (so depois do prazo de arrependimento).
  async girar(agora = Date.now()) {
    let mudou = false;
    for (const c of this.lista) {
      const p = c.indicadoPor && !c.premiado && c.cobrancas.find((x) => x.status === 'paga' && !x.devolvida && x.valor > 100 && agora - x.pagaEm > 9 * DIA), q = p && this.por(c.indicadoPor);
      if (p) { c.premiado = true; mudou = true; if (q) { if (q.pagoAte > agora) q.pagoAte += BONUS_DIAS * DIA; else if (!q.cancelaEm && !q.pagoAte) q.testeAte = Math.max(agora, q.testeAte || 0) + BONUS_DIAS * DIA; } }
      if (!c.email || !c.confirmado || !this.correio.ligado()) continue;
      const s = situacao(c, agora), etapa = s.cancelou ? null : s.tipo === 'vencendo' ? (s.dias <= 1 ? 'vespera' : 'antes') : s.tipo === 'atrasada' ? 'atrasada' : s.tipo === 'teste' && s.dias <= 1 ? 'teste' : s.tipo === 'bloqueada' ? 'travada' : null, k = etapa && `${etapa}|${s.ate}`;
      if (!k || c.aviso === k) continue; const v = reais(proxima(c).valor), d = data(s.ate);
      const t = { antes: ['A mensalidade vence em breve', `Sua assinatura vence em ${d}. Já dá para pagar ${v} pelo painel, com Pix ou cartão.`], vespera: ['A mensalidade vence amanhã', `Sua assinatura vence em ${d}. O valor é ${v}.`], atrasada: ['A mensalidade está atrasada', `Sua assinatura venceu em ${d}. Pague ${v} para o painel não parar.`], teste: ['Seu teste grátis está acabando', `O teste vai até ${d}. Para continuar, assine por ${v} pelo painel.`], travada: ['O painel está parado', `Seu acesso acabou em ${d}. Seus ajustes estão guardados: pague ${v} e ele volta na hora.`] }[etapa];
      try { await this.correio.enviar(c.email, { assunto: t[0], texto: [t[1], 'Se você já pagou, ignore este e-mail.'], botao: { nome: 'Abrir a assinatura', url: this.base + '/painel#plano' } }); c.aviso = k; mudou = true; } catch (e) { console.error('[lembrete]', e.message); }
    }
    if (mudou) this.gravar();
  }
}
