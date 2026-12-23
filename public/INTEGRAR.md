# Integração (instruções para o Claude do projeto da plataforma)

Objetivo: permitir que o simulador coloque robôs na live, **só no ambiente de teste**, mexendo o mínimo possível no código existente. Só faça isso em uma plataforma que seja de vocês.

Antes de editar, descubra como funcionam o chat, a presença/contagem de views, a sessão de login, o "seguir" e o modo só seguidores. Trabalhe em uma branch nova e mostre o plano ao usuário.

## 1. Criar a porta de teste na plataforma (arquivos novos)
Todas as rotas exigem o cabeçalho `x-sim-key` igual a `SIM_KEY` (segredo longo, comparado em tempo constante). Responda **404 em tudo** se `SIM_ATIVO` não for `1`. Nunca ligue `SIM_ATIVO` em produção.

| Rota | Entrada | Resposta |
|---|---|---|
| `GET /api/sim/status?canal=` | | `{ "ambiente": "teste", "views": 12, "soSeguidores": false, "aoVivo": true }` |
| `POST /api/sim/robos` | `{ canal, robos: [{ id, nome, cor, cargo, pais, aparelho, origem, naLista }] }` (até 500) | `{ sessoes: [{ id, nome, wsUrl }] }` |
| `POST /api/sim/criar-conta` | `{ canal, nome, email, senha }` | `{ id, nome, wsUrl }` |
| `POST /api/sim/entrar` | `{ canal, email, senha }` | `{ id, nome, wsUrl }` |
| `POST /api/sim/seguir` | `{ canal, id }` | `{ ok: true }` |
| `POST /api/sim/assistir` | `{ canal, id, tipo, alvo }` (`tipo`: `clipe` ou `vod`; `alvo`: link ou código) | `{ ok: true }` |
| `GET /api/sim/enquete?canal=` | | `{ enquete: { id, pergunta, opcoes: [{ id, texto, votos }] } }` ou `{ enquete: null }` |
| `POST /api/sim/votar` | `{ canal, id, enquete, opcao }` | `{ ok: true }` |
| `POST /api/sim/acao` | `{ canal, id, tipo, alvo, texto, valor }` | `{ ok: true }` |
| `GET /api/sim/imagem?canal=` | | JPEG, PNG ou WebP do quadro atual da live, até 3 MB (404 se não houver) |
| `DELETE /api/sim/robos?canal=` | | `{ apagados: 500 }` |

- `ambiente` só pode ser `"teste"` fora de produção: o simulador recusa qualquer outro valor.
- `aoVivo` diz se a live do canal está no ar. É opcional: sem ele, os pedidos não conseguem começar e parar junto com a live.
- `views` é o **mesmo número que o site mostra**, sem conta separada para robôs.
- `assistir`, `enquete` e `votar` são opcionais: crie só se a plataforma tiver clipes, vídeos gravados ou enquetes. Use as mesmas funções do site (contagem de view, regra de um voto por usuário) e recuse canais que não sejam de teste. Se a conta de view única usa IP, registre a view pelo usuário de teste.
- `acao` é opcional. `tipo` pode ser `comentario` (`alvo` é o clipe, `texto` é o comentário), `reacao` (`alvo` é o clipe, `valor` é `like`, `amei`, `risada`, `hype` ou `triste`), `inscricao` (`valor` de 1 a 3), `doacao` (`valor` em pontos e `texto`), `clipar` ou `denuncia` (`texto` é o motivo). Inscrição e doação só mostram o alerta: nunca mexem em dinheiro, saldo ou repasse. Recuse com 422 o que a plataforma não tiver.
- `pais` (duas letras), `aparelho` (`web`, `android`, `ios`), `origem` (`seguindo`, `navegar`, `recomendado`, `busca`, `direto`) e `naLista` (aparece ou não na lista do chat) são opcionais. Use nas estatísticas do canal de teste ou ignore.
- `imagem` é opcional: com ela, a IA comenta o que aparece na tela. Reaproveite a miniatura da live se já existir, ou extraia um quadro do vídeo (ex.: ffmpeg no HLS) a cada 10 a 15 segundos, com cerca de 640 px de largura. A imagem é enviada ao Google; use só na live de teste.
- `POST robos` cria usuários marcados com `teste = true` e uma sessão curta para cada um, sem passar pelo Google. O `cargo` é `viewer`, `inscrito` ou `mod`. Não dê permissões reais de moderação além do canal de teste.
- `seguir` chama a **mesma função** do botão Seguir, e só aceita usuários com `teste = true` ou com sessão aberta por `entrar`/`criar-conta`.
- `criar-conta` e `entrar` usam as **mesmas funções** de cadastro e login do site (mesmo hash de senha, mesmas validações) e devolvem uma sessão de chat dessa conta. Erro de dados: status 422 com `{ "erro": "mensagem em português" }`. Nunca grave a senha em log. Se o cadastro exige confirmar o e-mail, marque como confirmado apenas aqui.
- Essas contas **não** recebem `teste = true`, então o `DELETE` não as apaga. Marque-as com `conta_simulador = true` para ficarem fora de rankings, pagamentos e métricas.
- `DELETE` apaga somente usuários com `teste = true` do canal informado, com suas mensagens e seus follows. Confira o filtro antes de rodar.
- Usuários de teste ficam fora de rankings, pagamentos e métricas de anunciantes.

## 2. Chat
Cada sessão devolve um `wsUrl`, com o acesso daquele robô já dentro do link. O endereço precisa usar `wss://` e ficar no mesmo domínio da plataforma ou em um subdomínio dele. É um WebSocket que troca JSON:
- recebe `{ "tipo": "chat", "texto": "oi" }` e trata como uma mensagem normal daquele usuário
- envia `{ "tipo": "chat", "nome": "...", "texto": "..." }` para cada mensagem do canal
- envia `{ "tipo": "recusada", "motivo": "seguidores", "texto": "..." }` quando o chat barra a mensagem. `texto` é a mensagem original. Use outro motivo (ex.: `filtro`) para a moderação.

Se o chat de vocês usa Socket.IO, Supabase Realtime ou outro formato, crie uma rota de WebSocket só do ambiente de teste que traduza os dois lados. Conexão aberta conta como um espectador.

## 3. Conferir
1. Conectar com 5 robôs: o número de views do site sobe 6 (5 e o observador).
2. Escrever no chat pelo site: um robô responde.
3. Ligar o modo só seguidores: os robôs são barrados, seguem e voltam a falar.
4. Criar uma conta pela seção Contas e entrar com ela no site: tem que funcionar.
5. "Apagar robôs": nenhum usuário real foi alterado e os de teste sumiram.
6. Com `SIM_ATIVO` desligado, `/api/sim/status` responde 404.
7. Subir aos poucos: 50, 200, 500. Limite de conexões por IP pode barrar robôs, pois todos saem do mesmo computador.
