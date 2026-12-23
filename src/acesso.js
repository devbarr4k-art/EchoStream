// Quem entra no painel: senha, Google ou Twitch. So entra quem esta na lista de pessoas liberadas.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { join } from 'node:path';
import { gravarArquivo, lerArquivo } from './cofre.js';

export class Aviso extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
const hash = (t) => createHash('sha256').update(t).digest();
export const igual = (a, b) => timingSafeEqual(hash(String(a)), hash(String(b)));
const NOME = { google: 'Google', twitch: 'Twitch' }, DIAS = 7 * 864e5, HUMANO = 30 * 864e5;

export class Acesso {
  constructor({ pasta, env = process.env, buscar = fetch, base }) {
    Object.assign(this, { pasta, env, buscar, base: base.replace(/\/+$/, '') });
    this.sessoes = new Map(); this.voltas = new Map(); this.batidas = new Map();
    this.pessoas = lerArquivo(join(pasta, 'pessoas.json')) || []; this.cliente = null; // cliente(tipo, id, valor, extra): quem nao e da equipe
    setInterval(() => { const a = Date.now(); for (const m of [this.sessoes, this.voltas, this.batidas]) for (const [k, v] of m) if (v.ate < a) m.delete(k); }, 60000).unref();
  }
  // --- limite de tentativas: `max` vezes a cada `seg` segundos
  limitar(chave, max, seg, msg = 'Muitas tentativas seguidas. Espere um pouco e tente de novo.') {
    const k = hash(chave).toString('hex').slice(0, 24), a = Date.now(); let v = this.batidas.get(k);
    if (!v || v.ate < a) this.batidas.set(k, v = { n: 0, ate: a + seg * 1000 });
    if (++v.n > max) throw new Aviso(msg, 429);
  }
  perdoar(chave) { this.batidas.delete(hash(chave).toString('hex').slice(0, 24)); }

  // --- sessao: o cookie leva um numero sorteado, aqui fica so o resumo dele
  abrir(quem) { const c = randomBytes(32).toString('hex'); this.sessoes.set(hash(c).toString('hex'), { ...quem, ate: Date.now() + DIAS }); return c; }
  sessao(c) { const s = c && this.sessoes.get(hash(c).toString('hex')); return s && s.ate > Date.now() ? s : null; }
  fechar(c) { if (c) this.sessoes.delete(hash(c).toString('hex')); }

  // --- pessoas liberadas
  gravar() { gravarArquivo(join(this.pasta, 'pessoas.json'), this.pessoas); }
  sairDe(id) { for (const [k, s] of this.sessoes) if (s.tipo === 'cliente' && s.id === id) this.sessoes.delete(k); }
  liberar({ tipo, valor }) {
    if (!NOME[tipo]) throw new Aviso('Escolha Google ou Twitch.');
    valor = String(valor || '').trim().toLowerCase().replace(/^@/, '');
    if (tipo === 'google' && !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(valor)) throw new Aviso('Informe o e-mail da conta Google.');
    if (tipo === 'twitch' && !/^[a-z0-9_]{3,25}$/.test(valor)) throw new Aviso('Informe o nome de usuário da Twitch, sem o link.');
    if (this.pessoas.some((p) => p.tipo === tipo && p.valor === valor)) throw new Aviso('Essa pessoa já está liberada.');
    if (this.pessoas.length >= 100) throw new Aviso('O limite é de 100 pessoas.');
    this.pessoas.push({ tipo, valor, id: null }); this.gravar();
  }
  tirar({ tipo, valor }) {
    this.pessoas = this.pessoas.filter((p) => p.tipo !== tipo || p.valor !== valor); this.gravar();
    for (const [k, s] of this.sessoes) if (s.tipo === tipo && s.valor === valor) this.sessoes.delete(k); // sai na hora
  }
  // A primeira entrada prende a conta pelo numero dela: se o nome for trocado e outra pessoa pegar, nao entra.
  reconhecer(tipo, id, valor) {
    valor = valor.toLowerCase(); let p = this.pessoas.find((x) => x.tipo === tipo && x.id === id);
    if (!p) { p = this.pessoas.find((x) => x.tipo === tipo && x.valor === valor && !x.id); if (p) { p.id = id; this.gravar(); } }
    return p || null;
  }

  // --- Google e Twitch (OAuth)
  chaves(t) { const T = t.toUpperCase(), id = this.env[T + '_CLIENT_ID'], segredo = this.env[T + '_CLIENT_SECRET']; return id && segredo ? { id, segredo } : null; }
  volta(t) { return `${this.base}/entrar/${t}/volta`; }
  ida(tipo, extra) {
    const c = this.chaves(tipo); if (!c) return null;
    if (this.voltas.size > 5000) throw new Aviso('Muitas tentativas agora. Espere um pouco.', 429);
    const estado = randomBytes(24).toString('hex'), prova = randomBytes(32).toString('base64url');
    this.voltas.set(estado, { tipo, prova, extra, ate: Date.now() + 6e5 });
    const p = new URLSearchParams({ client_id: c.id, redirect_uri: this.volta(tipo), response_type: 'code', state: estado });
    if (tipo === 'google') { p.set('scope', 'openid email'); p.set('prompt', 'select_account'); p.set('code_challenge', hash(prova).toString('base64url')); p.set('code_challenge_method', 'S256'); }
    else p.set('scope', '');
    return { estado, url: (tipo === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth?' : 'https://id.twitch.tv/oauth2/authorize?') + p };
  }
  // Devolve a pessoa ou um codigo de erro para a tela de entrar.
  async chegada(tipo, q, estadoCookie) {
    const estado = q.get('state') || '', v = this.voltas.get(estado); this.voltas.delete(estado);
    if (!v || v.tipo !== tipo || v.ate < Date.now() || !estadoCookie || !igual(estado, estadoCookie)) return { erro: 'link' };
    if (q.get('error') || !q.get('code')) return { erro: 'cancelado' };
    const c = this.chaves(tipo); if (!c) return { erro: tipo };
    const ler = async (u, o) => { const r = await this.buscar(u, { ...o, redirect: 'error', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`${tipo} ${r.status}`); return r.json(); };
    let id, valor;
    try {
      const corpo = new URLSearchParams({ client_id: c.id, client_secret: c.segredo, code: q.get('code'), grant_type: 'authorization_code', redirect_uri: this.volta(tipo) });
      if (tipo === 'google') corpo.set('code_verifier', v.prova);
      const t = await ler(tipo === 'google' ? 'https://oauth2.googleapis.com/token' : 'https://id.twitch.tv/oauth2/token', { method: 'POST', body: corpo });
      const cab = { authorization: 'Bearer ' + t.access_token };
      if (tipo === 'google') { const u = await ler('https://openidconnect.googleapis.com/v1/userinfo', { headers: cab }); if (u.email_verified !== true) return { erro: 'negado' }; id = u.sub; valor = u.email; }
      else { const u = (await ler('https://api.twitch.tv/helix/users', { headers: { ...cab, 'client-id': c.id } })).data?.[0]; id = u?.id; valor = u?.login; }
      if (!id || !valor) throw new Error(tipo + ' sem conta');
    } catch (e) { console.error('[login]', e.message); return { erro: 'servico' }; }
    const p = this.reconhecer(tipo, String(id), String(valor)); if (p) return { pessoa: { tipo, valor: p.valor } }; if (!this.cliente) return { erro: 'negado' };
    const novo = this.cliente(tipo, String(id), String(valor).toLowerCase(), v.extra); return novo ? { pessoa: { tipo: 'cliente', id: novo.id } } : { erro: 'semconta' };
  }

  // --- "Nao sou um robo" (reCAPTCHA v2), so liga com as duas chaves. Passou uma vez, vale 30 dias no aparelho.
  captcha() { return this.env.RECAPTCHA_SITE_KEY && this.env.RECAPTCHA_SECRET_KEY ? this.env.RECAPTCHA_SITE_KEY : null; }
  assinar(ate) { return createHmac('sha256', 'echostream-humano|' + this.env.RECAPTCHA_SECRET_KEY).update(ate).digest('hex'); }
  confiavel(c) { if (!this.captcha()) return true; const [ate, s] = String(c || '').split('.'); return !!s && Number(ate) > Date.now() && igual(s, this.assinar(ate)); }
  async humano(resposta) {
    if (typeof resposta !== 'string' || !resposta) throw new Aviso('Marque a caixinha "Não sou um robô".', 403);
    let j; try { j = await (await this.buscar('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', body: new URLSearchParams({ secret: this.env.RECAPTCHA_SECRET_KEY, response: resposta }), signal: AbortSignal.timeout(5000) })).json(); } catch { j = { success: true }; } // Google fora do ar nao trava a entrada: ainda falta a senha
    if (!j.success) throw new Aviso('A confirmação não passou. Marque a caixinha de novo.', 403);
    const ate = String(Date.now() + HUMANO); return `${ate}.${this.assinar(ate)}`;
  }
}
