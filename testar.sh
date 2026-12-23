#!/bin/sh
# Roda as partes da suite ao mesmo tempo, cada uma em suas portas.
d=$(mktemp -d); i=0
for n in entrada recusa "robos respondem" "modo so" contas: pedidos: painel: gemini: avulsos: login: web: IA: "plataforma caindo" cofre: rede: casas: assinatura: clientes: vendas:; do i=$((i+1)); PORTA_TESTE=$((4700+i*10)) timeout 60 node --test --test-name-pattern="$n" teste.js > "$d/$i" 2>&1 & done; wait
grep -hE '^(✔|✖|ℹ fail)|Error|teste.js:' "$d"/*; rm -r "$d"
