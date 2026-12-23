// Le e grava os arquivos de dados. Com CHAVE_DADOS (32+ caracteres) tudo fica cifrado no disco.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const chave = () => (process.env.CHAVE_DADOS ? createHash('sha256').update('echostream-dados|' + process.env.CHAVE_DADOS).digest() : null);
export function fechar(texto) {
  const k = chave(); if (!k) return texto;
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', k, iv), d = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
  return 'v1:' + Buffer.concat([iv, c.getAuthTag(), d]).toString('base64');
}
export function abrir(t) {
  if (!t.startsWith('v1:')) return t; // gravado antes de ligar a chave
  const k = chave(); if (!k) throw new Error('Falta CHAVE_DADOS para abrir os dados.');
  const b = Buffer.from(t.slice(3), 'base64'), d = createDecipheriv('aes-256-gcm', k, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
// null = o arquivo ainda nao existe. Arquivo estragado da erro, para nunca gravar por cima sem querer.
export function lerArquivo(a) {
  let t; try { t = readFileSync(a, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try { return JSON.parse(abrir(t)); } catch { throw new Error(`Não consegui ler ${a}. Confira a CHAVE_DADOS ou corrija o arquivo.`); }
}
export function gravarArquivo(a, o) { mkdirSync(dirname(a), { recursive: true }); writeFileSync(a + '.tmp', fechar(JSON.stringify(o)), { mode: 0o600 }); renameSync(a + '.tmp', a); }
