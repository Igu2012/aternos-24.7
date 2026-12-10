# Minecraft Java AFK Bot (Render / Node.js)

Bot em Node.js usando `mineflayer` preparado para rodar no **Render** (plano gratuito) com servidor HTTP embutido, anti-AFK, reconexão automática e suporte a `/register` e `/login`.

## Variáveis de Ambiente no Render

Configure estas variáveis na aba **Environment** do seu Web Service no Render:

- `MC_HOST`: Endereço do servidor (ex: `meuservidor.aternos.me`)
- `MC_PORT`: Porta do servidor (ex: `25565` ou a porta dinâmica do servidor)
- `MC_USER`: Nome de usuário do bot no jogo (ex: `BotAFK`)
- `BOT_PASSWORD`: Senha usada caso o servidor tenha plugin de login (AuthMe/LoginSecurity)
- `MC_VERSION`: *(Opcional)* Versão exata do Minecraft (ex: `1.21.4`). Se não definir, o bot tenta detectar automaticamente.

## Como evitar que o Render desligue após 15 minutos

1. Após o deploy no Render, copie a URL pública gerada (ex: `https://seu-bot.onrender.com`).
2. Crie um monitor gratuito no **UptimeRobot** ou **cron-job.org** apontando para essa URL com intervalo de **5 a 10 minutos**.
