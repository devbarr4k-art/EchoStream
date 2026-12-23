// Planos e precos (em centavos). Usado pelo servidor e pelas paginas. O anual cobra 10 meses e vale 12.
export const PLANOS = {
  ensaio: { nome: 'Ensaio', mensal: 3900, robos: 100, chat: 30, canais: 2, acoes: 2000, para: 'Para ver se tudo funciona' },
  cheia: { nome: 'Live cheia', mensal: 8900, robos: 500, chat: 100, canais: 4, acoes: 10000, para: 'Para testar uma noite boa' },
  pico: { nome: 'Pico', mensal: 17900, robos: 1500, chat: 300, canais: 8, acoes: 50000, para: 'Para achar o limite da plataforma' },
};
export const TESTE = { dias: 3, robos: 50, chat: 15, canais: 1, acoes: 300 };
export const MESES_NO_ANO = 10, INDICADO_PCT = 10, BONUS_DIAS = 15;
export const ORDEM = Object.keys(PLANOS);
export const preco = (id, periodo) => PLANOS[id].mensal * (periodo === 'anual' ? MESES_NO_ANO : 1);
export const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });
// Precos publicos dos outros em 23/12/2026, dolar a R$ 5,65. Views e chat ao mesmo tempo, por mes.
export const COMPARAR = [
  { plano: 'ensaio', outros: [['viewbot.tv, 100 views e 40 no chat', 63800], ['stream-promotion, 100 views e 30 no chat', 20500]] },
  { plano: 'cheia', outros: [['viewbot.tv, 500 views e 50 no chat', 67200], ['stream-promotion, 500 views e 100 no chat', 90600]] },
  { plano: 'pico', outros: [['viewbot.tv, 1.500 views e 100 no chat', 157600], ['stream-promotion, 1.500 views e 300 no chat', 271900]] },
];
