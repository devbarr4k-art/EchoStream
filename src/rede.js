// Pedidos para a plataforma testada. No painel de clientes, so enderecos publicos: ninguem usa a EchoStream para alcancar redes internas.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const v4 = new net.BlockList(), v6 = new net.BlockList(), v6ruim = new net.BlockList();
for (const [r, m] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) v4.addSubnet(r, m, 'ipv4');
v6.addSubnet('2000::', 3, 'ipv6'); for (const [r, m] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) v6ruim.addSubnet(r, m, 'ipv6');
export function publico(ip) { const f = net.isIP(ip); return f === 4 ? !v4.check(ip, 'ipv4') : f === 6 ? v6.check(ip, 'ipv6') && !v6ruim.check(ip, 'ipv6') : false; }
const bloqueio = () => Object.assign(new Error('endereco interno'), { code: 'INTERNO' });
// Confere o numero de verdade na hora de conectar, entao trocar o DNS no meio nao adianta.
export const procurar = (nome, o, ok) => dns.lookup(nome, { ...o, all: true }, (e, l) => {
  if (e) return ok(e); if (!l.length || !l.every((x) => publico(x.address))) return ok(bloqueio());
  return o.all ? ok(null, l) : ok(null, l[0].address, l[0].family);
});
export function conferirHost(host) { const h = host.replace(/^\[|\]$/g, ''); if (net.isIP(h) && !publico(h)) throw bloqueio(); }

export function pedir(url, { metodo = 'GET', cabecalhos = {}, corpo, tempo = 20000, maximo = 5e6, fechado = false } = {}) {
  return new Promise((ok, erro) => {
    const u = new URL(url); if (fechado) conferirHost(u.hostname);
    const q = (u.protocol === 'https:' ? https : http).request(u, { method: metodo, headers: { ...cabecalhos, ...(corpo != null && { 'content-length': Buffer.byteLength(corpo) }) }, signal: AbortSignal.timeout(tempo), ...(fechado && { lookup: procurar }) }, (r) => {
      const p = []; let n = 0;
      r.on('data', (d) => { n += d.length; if (n > maximo) { q.destroy(); erro(new Error('grande demais')); } else p.push(d); });
      r.on('end', () => ok({ status: r.statusCode, tipo: String(r.headers['content-type'] || ''), dados: Buffer.concat(p) })); r.on('error', erro);
    });
    q.on('error', erro); q.end(corpo);
  });
}
