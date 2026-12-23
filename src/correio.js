// E-mails pela Resend, com a cara da EchoStream. Sem as chaves, nada e enviado.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export class Correio {
  constructor({ env = process.env, buscar = fetch } = {}) { this.env = env; this.buscar = buscar; }
  ligado() { return !!(this.env.RESEND_API_KEY && this.env.EMAIL_FROM); }
  async enviar(para, { assunto, texto, botao }) {
    if (!this.ligado()) return false; const f = "font-family:Inter,Arial,sans-serif";
    const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#09090b;padding:32px 16px"><table role="presentation" align="center" width="100%" style="max-width:520px;background:#1a1a21;border-radius:18px;padding:32px"><tr><td style="${f};color:#a78bfa;font-weight:700;font-size:20px">EchoStream</td></tr><tr><td style="${f};color:#fafafa;font-weight:700;font-size:26px;line-height:1.2;padding:22px 0 12px">${esc(assunto)}</td></tr><tr><td style="${f};color:#d4d4d8;font-size:16px;line-height:1.55">${texto.map((t) => `<p style="margin:0 0 12px">${esc(t)}</p>`).join('')}</td></tr>${botao ? `<tr><td style="padding-top:14px"><a href="${esc(botao.url)}" style="${f};display:inline-block;background:#7c3aed;color:#fff;font-weight:600;font-size:16px;text-decoration:none;border-radius:12px;padding:14px 22px">${esc(botao.nome)}</a></td></tr>` : ''}</table></body></html>`;
    const r = await this.buscar('https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${this.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: this.env.EMAIL_FROM, to: [para], subject: assunto, html, text: [assunto, ...texto, botao?.url].filter(Boolean).join('\n\n') }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('resend ' + r.status); return true;
  }
}
