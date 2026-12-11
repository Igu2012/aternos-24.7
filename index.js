const http = require('http');
const https = require('https');
const mineflayer = require('mineflayer');

let bot = null;
let isConnected = false;
let isConnecting = false;
let offlineSince = Date.now(); // Começa contando desde que o serviço inicia
let notifiedOffline = false;

// 1. Servidor HTTP exigido pelo Render (responde ao monitor externo)
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(isConnected ? 'Bot ONLINE no servidor!' : 'Bot verificando servidor a cada 15s...');
}).listen(PORT, () => {
  console.log(`Servidor HTTP rodando na porta ${PORT}`);
});

// 2. Auto-ping a cada 10 minutos na URL pública do Render (reforço anti-hibernação)
setInterval(() => {
  const externalUrl = process.env.RENDER_EXTERNAL_URL;
  if (!externalUrl) return;
  https.get(externalUrl, (res) => {
    console.log(`[Keep-Alive HTTP] Status: ${res.statusCode}`);
  }).on('error', () => {});
}, 10 * 60 * 1000);

// 3. Função para enviar notificação push via Webhooky
function sendNotification(title, message, sound = 'notification_1') {
  const webhookUrl = process.env.WEBHOOK_URL;
  if (!webhookUrl) {
    console.log('[Webhooky] WEBHOOK_URL não configurada nas variáveis de ambiente.');
    return;
  }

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
    }, (res) => {
      console.log(`[Webhooky] Notificação enviada ("${title}") - Status: ${res.statusCode}`);
    });

    req.on('error', (err) => console.log('[Webhooky] Erro ao enviar:', err.message));
    req.write(payload);
    req.end();
  } catch (err) {
    console.log('[Webhooky] URL inválida:', err.message);
  }
}

// 4. Função de conexão do bot
function connectBot() {
  if (isConnected || isConnecting) return;
  isConnecting = true;

  if (bot) {
    try {
      bot.removeAllListeners();
      bot.end();
    } catch (_) {}
    bot = null;
  }

  const password = process.env.BOT_PASSWORD || 'SenhaForte123';
  const host = process.env.MC_HOST || 'seu-servidor.aternos.me';
  const port = parseInt(process.env.MC_PORT) || 25565;

  console.log(`[Verificação 15s] Tentando conectar em ${host}:${port}...`);

  try {
    bot = mineflayer.createBot({
      host,
      port,
      username: process.env.MC_USER || 'BotAFK',
      auth: 'offline',
      version: process.env.MC_VERSION || false,
      physicsEnabled: false,
      checkTimeoutInterval: 90 * 1000
    });
  } catch (err) {
    isConnecting = false;
    console.log('Falha ao criar bot:', err.message);
    return;
  }

  // Timeout de segurança: se demorar mais de 12s para responder (servidor offline), libera para próxima tentativa
  const connectTimeout = setTimeout(() => {
    if (!isConnected) {
      isConnecting = false;
      try { bot.end(); } catch (_) {}
    }
  }, 12000);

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

  bot.on('messagestr', (message) => {
    const msg = message.toLowerCase();
    if (msg.includes('/register')) {
      setTimeout(() => bot.chat(`/register ${password} ${password}`), 1500);
    } else if (msg.includes('/login')) {
      setTimeout(() => bot.chat(`/login ${password}`), 1500);
    }
  });

  bot.on('spawn', () => {
    clearTimeout(connectTimeout);
    isConnecting = false;
    isConnected = true;
    console.log('Bot conectado e pronto!');

    if (notifiedOffline) {
      const downtimeMin = Math.max(1, Math.round((Date.now() - offlineSince) / 60000));
      sendNotification(
        'Servidor Online!',
        `O bot entrou no servidor após ~${downtimeMin} min offline.`,
        'level_up_1'
      );
    }

    offlineSince = null;
    notifiedOffline = false;

    if (antiAfkInterval) clearInterval(antiAfkInterval);

    antiAfkInterval = setInterval(() => {
      if (!bot || !bot.entity) return;
      const action = Math.floor(Math.random() * 3);

      if (action === 0) {
        bot.swingArm('right');
      } else if (action === 1) {
        bot.setControlState('sneak', true);
        setTimeout(() => {
          if (bot && bot.entity) bot.setControlState('sneak', false);
        }, 600);
      } else {
        const yaw = (Math.random() - 0.5) * Math.PI * 2;
        const pitch = (Math.random() - 0.5) * 0.5;
        bot.look(yaw, pitch, true);
        bot.swingArm('right');
      }
    }, 15000);
  });

  const handleDisconnect = (reason) => {
    clearTimeout(connectTimeout);
    if (antiAfkInterval) clearInterval(antiAfkInterval);
    if (isConnected || !offlineSince) {
      offlineSince = Date.now();
    }
    isConnected = false;
    isConnecting = false;
    console.log(`Desconectado (${reason}). Aguardando ciclo de 15s...`);
  };

  bot.on('kicked', (reason) => handleDisconnect('Expulso'));
  bot.on('error', (err) => handleDisconnect(err.message));
  bot.on('end', () => handleDisconnect('Fim da conexão'));
}

// 5. Loop principal a cada 15 segundos: verifica se precisa conectar e checa os 2 minutos offline
setInterval(() => {
  if (!isConnected) {
    if (!offlineSince) offlineSince = Date.now();

    const offlineDuration = Date.now() - offlineSince;
    if (offlineDuration >= 120000 && !notifiedOffline) {
      notifiedOffline = true;
      sendNotification(
        'Servidor Offline',
        'O servidor está fora do ar há mais de 2 minutos. Verificando a cada 15s...',
        'error_1'
      );
    }

    connectBot();
  }
}, 15000);

// Envia uma notificação de confirmação ao iniciar o serviço e já tenta conectar
sendNotification('Bot Iniciado', 'Monitoramento a cada 15s ativado no Render.', 'notification_1');
connectBot();
