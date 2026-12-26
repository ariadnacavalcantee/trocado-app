# Trocado

App web de controle financeiro com lançamento por frase e robô de WhatsApp.

- `src/core.js`: cálculos, classificação e leitura das frases. O app e o robô usam este mesmo arquivo.
- `src/main.jsx`, `graficos.jsx`, `estilo.css`: telas.
- `src/dados.js`: onde os dados ficam (Supabase, conta do Claude ou navegador).
- `supabase/migrations/0001_inicial.sql`: tabelas e regras de acesso.
- `supabase/functions/whatsapp/`: webhook oficial da Meta. `core.js` ali é cópia de `src/core.js`; `npm run copia` atualiza.
- `tests/`: testes das regras, do banco e do robô.

## Rodar

    npm install
    npm test
    npm run dev

Sem configuração, o app salva no navegador. Para usar o banco, copie `.env.example` para `.env` e preencha.

## Publicar o banco e o robô

    npx supabase link --project-ref SEU_PROJETO
    npx supabase db push
    npx supabase secrets set WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_APP_SECRET=... WHATSAPP_VERIFY_TOKEN=...
    npx supabase functions deploy whatsapp --no-verify-jwt

`--no-verify-jwt` é necessário porque quem chama é a Meta. A função confere a assinatura de cada mensagem com a chave secreta do app.
