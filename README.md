# EchoStream

Robôs que assistem, conversam, seguem e votam na live da **nossa plataforma**, em ambiente de teste. A home fica em `/` e o painel em `/painel`.

Os robôs só entram em uma plataforma que tenha a porta de teste do `INTEGRAR.md`. Não funciona na Twitch nem na Kick.

## Abrir
1. Instale o Node.js 22 ou mais novo (nodejs.org).
2. Dê dois cliques em `Iniciar.bat`. Na primeira vez ele baixa as dependências.
3. O painel abre em http://localhost:4870. Em **Ajustes**, toque em **Usar live de exemplo**.

## Abrir na web
Precisa de um servidor sempre ligado, com Node.js 22 e HTTPS na frente (a Vercel não roda o painel, porque os robôs mantêm conexões abertas). A Vercel publica só a home, pela pasta `public`; quando houver servidor, aponte `/painel` para ele no `vercel.json`.
- `HOST=0.0.0.0` se o HTTPS vier de outra máquina. No mesmo servidor, deixe sem.
- `SENHA_PAINEL`: senha de entrada, com 12 caracteres ou mais. Sem ela o painel não abre na web.
- `PROXY=1` quando houver um proxy HTTPS na frente.
- `PASTA_DADOS`: pasta que não se perde ao reiniciar.
- `URL_PUBLICA`: endereço do site, como `https://echostream.exemplo.com`. É preciso para o login com Google e Twitch.
- `MAX_ROBOS`: limite de robôs ao mesmo tempo (padrão 5000).

Todos que entram usam o mesmo painel: os pedidos de um aparecem para o outro.

## Login com Google e Twitch
Os botões já estão na tela de entrar. Para ligar, coloque as chaves no `.env` do servidor. A senha da equipe continua funcionando.

**Google** (console.cloud.google.com, em APIs e serviços, Credenciais): crie um ID do cliente OAuth do tipo Aplicativo da Web, com o endereço de volta `https://SEU-SITE/entrar/google/volta`. Preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.

**Twitch** (dev.twitch.tv/console, em Applications): registre um aplicativo do tipo Confidential, com o endereço de volta `https://SEU-SITE/entrar/twitch/volta`. Preencha `TWITCH_CLIENT_ID` e `TWITCH_CLIENT_SECRET`.

No computador, os endereços de volta são `http://localhost:4870/entrar/google/volta` e `http://localhost:4870/entrar/twitch/volta`.

Entrar com Google ou Twitch não basta: a pessoa precisa estar em **Ajustes, Quem pode entrar**. Esse login é só do painel. As contas dos robôs continuam na aba Contas.

## Segurança
Mesmas regras do Mesaí:
- Só carrega código do próprio site, do Google Fonts e do reCAPTCHA. Nenhum outro site consegue embutir o painel.
- HTTPS obrigatório no navegador, câmera, microfone e localização bloqueados.
- Limite de tentativas: 8 senhas a cada 10 minutos e limite nos outros botões.
- Erro inesperado não mostra detalhe na tela.
- Confirmação "Não sou um robô" na senha, com `RECAPTCHA_SITE_KEY` e `RECAPTCHA_SECRET_KEY` (reCAPTCHA v2). O aparelho fica lembrado por 30 dias. Sem as chaves, fica desligada.

## Pedidos
Viewbot, Chatbot, Chatbot com IA, Followbot, Clipbot, Vodbot, Pollbot e Raid. Cada pedido tem quantidade, tempo de chegada e duração. Dá para mudar a quantidade ou parar no meio, e fazer o pedido começar e parar junto com a live.

No Chat você pode colar suas próprias mensagens, uma por linha, com {canal}, {views}, {dia}, {elogio}, {comida} e {reacao}.

Os tamanhos prontos enviam views, chat e seguidores de uma vez. A aba **Deck** tem botões rápidos e gera um link para cada botão do Stream Deck.

Em **Ao vivo** você fala por um robô, agita o chat por alguns segundos ou faz os robôs reagirem.

## Ligar na plataforma de vocês
Ela precisa de uma "porta de teste". Abra o projeto no Claude do notebook e peça:

> Leia o arquivo INTEGRAR.md da pasta do EchoStream e faça a integração no nosso projeto.

## Os robôs
- Não abrem navegador nem usam conta do Google. Cada um é um usuário de teste ligado direto no chat.
- Cada um tem um jeito de escrever. Eles puxam assunto, respondem uns aos outros e respondem você (cite um com @).
- Com o chat só para seguidores, o robô é barrado, segue o canal e tenta de novo. A porcentagem que aceita seguir é ajustável.

## Contas
Na seção **Contas** você cria contas na plataforma ou conecta as que já existem, uma por uma, com e-mail e senha.
- Elas entram primeiro na live, e os robôs automáticos completam o resto. Em Ajustes, marque "Usar só as contas conectadas" para não ter automáticos.
- Os dados ficam em `dados/contas.json`, **com a senha legível**, só neste computador. Use senhas exclusivas para teste e não envie essa pasta a ninguém.
- "Remover" tira a conta do simulador, mas não a apaga da plataforma. "Apagar robôs" também não mexe nelas.
- A live de exemplo esquece as contas quando o simulador fecha.

## Falas com IA
No pedido **Chat com IA**, as falas acompanham o tema da live (em Ajustes), o que as pessoas escrevem, o que você contar em "O que está rolando agora" e a imagem da live, se a plataforma enviar. A IA não ouve o áudio.

**Gemini (grátis):** crie uma chave em https://aistudio.google.com/apikey e cole em Ajustes. O modelo é o `gemini-3.5-flash-lite` (`MODELO_GEMINI` troca). O plano grátis tem limite por minuto e por dia, que você vê em https://aistudio.google.com/rate-limit. Quando acaba, os robôs voltam às falas prontas e a IA tenta de novo depois.
O Google pode usar o que for enviado no plano grátis para melhorar os produtos dele, com revisão por pessoas. A API é só para maiores de 18 anos. Use apenas em live de teste, sem dados pessoais. A chave fica legível em `dados/gemini.json`.

**Claude (pago):** `PROVEDOR_IA=claude`, com `ant auth login` (ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart) ou `ANTHROPIC_API_KEY` no `.env`. O padrão é o Claude Opus 5.6, que exige retenção de dados por 30 dias; `MODELO_IA=claude-haiku-5-5` sai bem mais barato. Para sozinho em US$ 2 estimados por execução (`LIMITE_IA_USD`).

## Testes
`npm test`, ou `sh testar.sh` para rodar as partes ao mesmo tempo.
