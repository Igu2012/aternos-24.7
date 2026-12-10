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
    version: process.env.MC_VERSION || false,
    physicsEnabled: false // Evita invalid_player_movement entre 26.1 -> 26.3 e EasyAuth
  });

  let antiAfkInterval = null;
  let loggedIn = false;

  // Detecta mensagens do EasyAuth no chat
  bot.on('messagestr', (message) => {
    const msg = message.toLowerCase();

    if (msg.includes('/register')) {
      setTimeout(() => bot.chat(`/register ${password} ${password}`), 1500);
    } else if (msg.includes('/login')) {
      setTimeout(() => bot.chat(`/login ${password}`), 1500);
    } else if (msg.includes('logged in') || msg.includes('logado') || msg.includes('registered') || msg.includes('registrado')) {
      loggedIn = true;
    }
  });

  bot.on('spawn', () => {
    console.log('Bot conectado e pronto!');

    if (antiAfkInterval) clearInterval(antiAfkInterval);

    // Aguarda 5 segundos para o EasyAuth autenticar antes de iniciar o anti-AFK seguro
    setTimeout(() => {
      antiAfkInterval = setInterval(() => {
        if (!bot.entity) return;
        // Balança o braço e gira levemente a cabeça sem enviar pacotes de posição/pulo
        bot.swingArm('right');
        const yaw = (Math.random() - 0.5) * Math.PI;
        bot.look(yaw, 0, true);
      }, 20000);
    }, 5000);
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
