// InfinitePay: o link de pagamento sai so com a InfiniteTag. O aviso de pago nao e assinado,
// entao nada e liberado sem perguntar de novo para a InfinitePay.
import { Aviso } from './acesso.js';
const API = 'https://api.checkout.infinitepay.io';

export class InfinitePay {
  constructor({ env = process.env, buscar = fetch } = {}) { this.env = env; this.buscar = buscar; }
  tag() { return (this.env.INFINITEPAY_HANDLE || '').trim().replace(/^\$/, ''); }
  async post(cam, corpo) {
    if (!this.tag()) throw new Aviso('O pagamento ainda não está ligado.', 503);
    let r, j = {}; try { r = await this.buscar(API + cam, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: this.tag(), ...corpo }), signal: AbortSignal.timeout(15000) }); j = await r.json().catch(() => ({})); } catch (e) { console.error('[infinitepay]', cam, e.message); throw new Aviso('A InfinitePay não respondeu. Tente de novo.', 502); }
    if (!r.ok) { console.error('[infinitepay]', cam, r.status); throw new Aviso('A InfinitePay recusou a cobrança. Tente de novo.', 502); }
    return j;
  }
  async link({ nsu, descricao, valor, volta, aviso, nome }) {
    const j = await this.post('/links', { items: [{ quantity: 1, price: valor, description: descricao }], order_nsu: nsu, redirect_url: volta, webhook_url: aviso, ...(nome && { customer: { name: nome } }) });
    if (typeof j.url !== 'string' || !j.url.startsWith('https://')) throw new Aviso('A InfinitePay não devolveu o link de pagamento.', 502); return j.url;
  }
  async conferir({ nsu, transacao, slug }) {
    const j = await this.post('/payment_check', { order_nsu: nsu, transaction_nsu: transacao, slug });
    return { pago: j.success === true && j.paid === true, valor: Number(j.amount) || 0, metodo: typeof j.capture_method === 'string' ? j.capture_method : null };
  }
}
