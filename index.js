const http = require('http');
const mineflayer = require('mineflayer');

// Servidor HTTP simples exigido pelo Render para manter o Web Service ativo
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Bot online');
}).listen(process.env.PORT || 3000, () => {
  console.log(`Servidor HTTP rodando na porta ${process.env.PORT || 3000}`);
});

function createBot() {
  const password = process.env.BOT_PASSWORD || 'SenhaForte123';

  const bot = mineflayer.createBot({
    host: process.env.MC_HOST || 'seu-servidor.aternos.me',
    port: parseInt(process.env.MC_PORT) || 25565,
    username: process.env.MC_USER || 'BotAFK',
    auth: 'offline',
    version: process.env.MC_VERSION || false
  });

  let antiAfkInterval = null;

  // Detecta mensagens de plugins de autenticação no chat (AuthMe, LoginSecurity, etc.)
  bot.on('messagestr', (message) => {
    const msg = message.toLowerCase();

    if (msg.includes('/register')) {
      setTimeout(() => bot.chat(`/register ${password} ${password}`), 1500);
    } else if (msg.includes('/login')) {
      setTimeout(() => bot.chat(`/login ${password}`), 1500);
    }
  });

  bot.on('spawn', () => {
    console.log('Bot conectado e pronto!');

    if (antiAfkInterval) clearInterval(antiAfkInterval);

    antiAfkInterval = setInterval(() => {
      if (!bot.entity) return;
      bot.setControlState('jump', true);
      setTimeout(() => bot.setControlState('jump', false), 500);
      bot.look(Math.random() * Math.PI * 2, 0);
    }, 15000);
  });

  bot.on('kicked', (reason) => console.log('Expulso:', reason));
  bot.on('error', (err) => console.log('Erro:', err.message));

  bot.on('end', () => {
    if (antiAfkInterval) clearInterval(antiAfkInterval);
    console.log('Desconectado. Reconectando em 10s...');
    setTimeout(createBot, 10000);
  });
}

createBot();
