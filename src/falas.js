// Personalidades e conversas prontas (funcionam sem IA).
export const um = (a) => a[Math.floor(Math.random() * a.length)];
const chance = (p) => Math.random() < p;
const A = ['lucas','bia','joao','duda','rafa','nanda','leo','mari','gui','caio','lari','pedro','vitor','manu','teteu','juh','bruno','carol','igor','sah'];
const B = ['gamer','zin','_br','plays','xd','ttv','fps','011','lol','_oficial','noob','pro','777','zera','tv','do_grau','cs','021','games','z'];
const CORES = ['#ff7a59','#4cc9f0','#f9c74f','#90be6d','#f28482','#9bb1ff','#43c59e','#ffafcc'];

let n = 0;
// Sorteia pelo peso: [['BR', 60], ['PT', 40]] ou { web: 50, ios: 20 }.
const pesado = (l) => { l = Array.isArray(l) ? l : Object.entries(l || {}); let x = Math.random() * l.reduce((s, [, p]) => s + p, 0); for (const [k, p] of l) if ((x -= p) < 0) return k; };
export const novoRobo = (perfil) => {
  n++; const s = Math.random();
  return { id: `robo_${Date.now().toString(36)}_${n}`, nome: `${um(A)}${um(B)}${n}`, cor: um(CORES), cargo: s < .02 ? 'mod' : s < .2 ? 'inscrito' : 'viewer', ...(perfil && { pais: pesado(perfil.paises), aparelho: pesado(perfil.aparelhos), origem: pesado(perfil.origens), naLista: Math.random() * 100 < perfil.naLista }) };
};

// Cada robo mantem o mesmo jeito do comeco ao fim. Poucos falam muito, a maioria quase nada.
export const novaPersona = () => ({
  peso: Math.random() ** 4,
  minusculo: chance(.8), abrevia: chance(.55), semAcento: chance(.4), erra: chance(.2),
  risada: um(['kkkkk','KKKKKKK','kkk','hahaha','rsrs','kkkkkkkkkkkk']),
  emoji: chance(.3) ? um(['😂','🔥','💀','❤️','😭','👀']) : '',
  jeito: um(['animado','zoeiro','de poucas palavras','curioso','fã antigo do canal','novato perdido','reclamão bem-humorado','entendido do assunto']),
});
const ABREV = { você:'vc', vocês:'vcs', não:'n', também:'tb', porque:'pq', que:'q', muito:'mt', hoje:'hj', beleza:'blz', mesmo:'msm', quando:'qnd', está:'tá', cadê:'kd' };
export function vestir(texto, p) {
  let t = texto.replaceAll('{ri}', p.risada);
  if (p.abrevia && !/[A-Z]{4}/.test(t)) t = t.replace(/[\p{L}]+/gu, (w) => ABREV[w.toLowerCase()] && chance(.7) ? ABREV[w.toLowerCase()] : w);
  if (p.semAcento) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (p.minusculo && !/[A-Z]{4}/.test(t)) t = t.toLowerCase();
  if (p.erra && chance(.12) && t.length > 8) { const i = 2 + Math.floor(Math.random() * (t.length - 5)); if (/\w\w/.test(t.slice(i, i + 2))) t = t.slice(0, i) + t[i + 1] + t[i] + t.slice(i + 2); }
  if (p.emoji && chance(.35)) t += ' ' + p.emoji;
  return t;
}

// [abertura, respostas possiveis]
export const PAPOS = [
  ['Alguém sabe há quanto tempo a live tá on?', ['acho que umas 2 horas','cheguei faz uns 40 min e já tava on','desde cedo {ri}']],
  ['Tá travando pra mais alguém?', ['aqui tá liso','aqui também travou','dá F5 que volta','baixa a qualidade que resolve','é a sua internet {ri}']],
  ['Qual o nome dessa música?', ['também queria saber','joga no shazam','essa é boa demais','streamer coloca o nome na tela pfv']],
  ['Primeira vez aqui, o que eu perdi?', ['bem vindo!','perdeu a melhor parte {ri}','bem vindo, já segue aí','cola sempre que é bom']],
  ['Qual a config do pc dele?', ['tem na descrição','deve ser uma 4070','um pc da nasa {ri}','melhor que o meu com certeza']],
  ['Vocês são de onde?', ['SP aqui','Minas uai','Recife na área','interior do Paraná','RJ','Portugal']],
  ['Que horas ele costuma abrir live?', ['quase sempre umas 20h','de noite','quando dá na telha {ri}','ativa a notificação que é mais fácil']],
  ['Vocês jogam também ou só assistem?', ['só assisto, sou muito ruim','jogo todo dia','jogava, vendi a conta {ri}','jogo mal mas jogo']],
  ['Tô vendo do trabalho, ninguém me dedura', ['{ri}','tamo junto','aqui é da aula','chefe tá no chat hein']],
  ['Alguém mais com fome?', ['acabei de pedir pizza','sempre','para que eu tô de dieta','fiz um miojo agora']],
  ['Mano, essa foi por muito pouco', ['quase infartei','eu já tinha desistido','{ri}','foi sorte, admite']],
  ['Acho que ele tá melhor que ontem', ['ontem tava triste {ri}','concordo','tá nada','ontem tava com sono']],
];
export const SOLTAS = ['Boa noite chat','Salve salve','{ri}','Essa live tá boa demais','Já segui','Vim do tiktok','Volta amanhã?','Aumenta o volume do jogo','Manda salve','Hoje tá inspirado','Não acredito nisso','GG','Agora vai','Coloca uma música aí','Só mais uma','Deixei nos favoritos','Voltei, fui pegar água','Que isso','Tô rindo sozinho aqui','Esse chat é o melhor'];
const SPAM = ['GANHE SEGUIDORES GRATIS bit.example/ganhe','AAAAAAAAAAAAAAAAAAAAAAAAAAAA','entra no meu canal entra no meu canal entra no meu canal','🚨🚨🚨 PROMO 🚨🚨🚨 promo.example'];
const PALAVRAO = ['que merda foi essa','vai se foder','porra mano','streamer do caralho'];
export const proibida = () => um(chance(.5) ? SPAM : PALAVRAO);
export const EVENTOS = {
  jogada: ['QUE ISSOOOO','GG','clipa isso','CLIPA CLIPA','monstro demais','🔥🔥🔥','absurdo','tá maluco','jogou muito','👏👏👏'],
  morreu: ['F','F no chat','{ri}','eu avisei','acontece','nossa que azar','💀💀','de novo não','volta e tenta de novo'],
  engracado: ['{ri}','{ri} {ri}','😂😂😂','não aguento','chorei','KKKKKKKKKKK','muito bom','repete'],
  travou: ['travou','caiu?','aqui travou também','tela preta','cadê a live','voltou?','F5 gente','aqui voltou'],
  raid: ['chegamos','RAID RAID','salve galera','viemos da outra live','bem vindos','quanta gente','boa noite povo','bem vinda raid'],
};
export function responderPessoa(texto) {
  const t = texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(oi|ola|eae|salve|boa noite|bom dia|boa tarde|cheguei)\b/.test(t)) return ['salve','opa, boa','bem vindo','e aí, beleza?','chegou na hora boa'];
  if (/(kk|haha|rs)/.test(t)) return ['{ri}','não aguento {ri}','muito bom'];
  if (/trav|lag|caiu/.test(t)) return ['aqui tá normal','aqui travou também','dá F5'];
  if (/\b(tchau|flw|falou|fui|vou dormir)\b/.test(t)) return ['falou, até amanhã','flw','já vai? fica mais'];
  if (t.includes('?')) return ['boa pergunta','também queria saber','acho que sim','não faço ideia {ri}','pergunta pro streamer','depende'];
  return ['verdade','concordo','sério?','também acho','{ri}','nada a ver mano','pior que é'];
}
