const http = require('http');
const https = require('https');
const mineflayer = require('mineflayer');

// Servidor HTTP simples exigido pelo Render para manter o Web Service ativo
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Bot online');
}).listen(process.env.PORT || 3000, () => {
  console.log(`Servidor HTTP rodando na porta ${process.env.PORT || 3000}`);
});

// Função para enviar notificação push via Webhooky
function sendNotification(title, message, sound = 'notification_1') {
  const webhookUrl = process.env.WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    const parsedUrl = new URL(webhookUrl);
    const payload = JSON.stringify({
      title,
      message,
      sound,
      vibrate: true
    });

    const req = https.request({
      hostname: parsedUrl.hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    });

    req.on('error', (err) => console.log('Erro ao enviar notificação:', err.message));
    req.write(payload);
    req.end();
  } catch (err) {
    console.log('URL de webhook inválida:', err.message);
  }
}

// Controle de estado offline para notificações
let offlineSince = null;
let notifiedOffline = false;

function createBot() {
  const password = process.env.BOT_PASSWORD || 'SenhaForte123';

  const bot = mineflayer.createBot({
    host: process.env.MC_HOST || 'seu-servidor.aternos.me',
    port: parseInt(process.env.MC_PORT) || 25565,
    username: process.env.MC_USER || 'BotAFK',
    auth: 'offline',
    version: process.env.MC_VERSION || false,
    physicsEnabled: false,
    checkTimeoutInterval: 90 * 1000 // Tolera até 90s de lag antes de desconectar
  });

  // Workaround para Minecraft 26.3: bloqueia pacotes de posição extras após o spawn
  let sentInitialPosition = false;
  const originalWrite = bot._client.write.bind(bot._client);
  bot._client.write = (name, params) => {
    if (name === 'position' || name === 'position_look') {
      if (sentInitialPosition) return;
      sentInitialPosition = true;
    }
    return originalWrite(name, params);
  };

  let antiAfkInterval = null;

  // Detecta mensagens do EasyAuth no chat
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

    // Se havia notificado que o servidor caiu, avisa que voltou
    if (notifiedOffline) {
      const downtimeMin = Math.round((Date.now() - offlineSince) / 60000);
      sendNotification(
        'Servidor Online!',
        `O bot reconectou com sucesso após ~${downtimeMin} min offline.`,
        'level_up_1'
      );
    }

    // Reseta os contadores de queda
    offlineSince = null;
    notifiedOffline = false;

    if (antiAfkInterval) clearInterval(antiAfkInterval);

    // Ações anti-AFK variadas e seguras a cada 15 segundos (sem alterar posição XYZ)
    antiAfkInterval = setInterval(() => {
      if (!bot.entity) return;

      const action = Math.floor(Math.random() * 3);

      if (action === 0) {
        // Dá um tapa no ar
        bot.swingArm('right');
      } else if (action === 1) {
        // Agacha (shift) e levanta após 600ms
        bot.setControlState('sneak', true);
        setTimeout(() => {
          if (bot.entity) bot.setControlState('sneak', false);
        }, 600);
      } else {
        // Olha para uma direção aleatória e dá um tapa
        const yaw = (Math.random() - 0.5) * Math.PI * 2;
        const pitch = (Math.random() - 0.5) * 0.5;
        bot.look(yaw, pitch, true);
        bot.swingArm('right');
      }
    }, 15000);
  });

  bot.on('kicked', (reason) => console.log('Expulso:', reason));
  bot.on('error', (err) => console.log('Erro:', err.message));

  bot.on('end', () => {
    if (antiAfkInterval) clearInterval(antiAfkInterval);

    // Marca o horário exato da primeira queda
    if (!offlineSince) {
      offlineSince = Date.now();
    }

    // Se já passou 2 minutos (120000 ms) tentando reconectar e ainda não notificou
    const offlineDuration = Date.now() - offlineSince;
    if (offlineDuration >= 120000 && !notifiedOffline) {
      notifiedOffline = true;
      sendNotification(
        'Servidor Offline',
        'O servidor está fora do ar há mais de 2 minutos. O bot continua tentando reconectar...',
        'error_1'
      );
    }

    console.log('Desconectado. Reconectando em 10s...');
    setTimeout(createBot, 10000);
  });
}

createBot();
