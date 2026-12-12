const http = require('http');
const https = require('https');
const net = require('net');
const dns = require('dns').promises;
const mineflayer = require('mineflayer');

let bot = null;
let isConnected = false;
let isConnecting = false;
let isChecking = false;
let offlineSince = null;
let notifiedOffline = false;
let lastPingAt = new Date().toISOString();

const PORT = process.env.PORT || 3000;
const HOST = process.env.MC_HOST || 'seu-servidor.aternos.me';
const MC_PORT = parseInt(process.env.MC_PORT) || 25565;

// 1. Servidor HTTP com rota /health para o GitHub Actions e monitores externos
http.createServer((req, res) => {
  lastPingAt = new Date().toISOString();

  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      status: 'ok',
      botOnline: isConnected,
      uptimeSeconds: Math.floor(process.uptime()),
      lastPingAt
    }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(isConnected ? 'Bot ONLINE no servidor!' : 'Bot verificando servidor a cada 15s...');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor HTTP rodando na porta ${PORT}`);
});

// 2. Reforço interno de atividade HTTP a cada 4 minutos
setInterval(() => {
  const externalUrl = process.env.RENDER_EXTERNAL_URL;
  if (!externalUrl) return;
  https.get(`${externalUrl}/health`, (res) => {
    res.resume();
  }).on('error', () => {});
}, 4 * 60 * 1000);

// 3. Função para enviar notificação push via Webhooky
function sendNotification(title, message, sound = 'notification_1') {
  const webhookUrl = process.env.WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    const parsedUrl = new URL(webhookUrl);
    const payload = JSON.stringify({ title, message, sound, vibrate: true });

    const req = https.request({
      hostname: parsedUrl.hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      console.log(`[Webhooky] "${title}" enviado - Status: ${res.statusCode}`);
    });

    req.on('error', (err) => console.log('[Webhooky] Erro:', err.message));
    req.write(payload);
    req.end();
  } catch (err) {
    console.log('[Webhooky] URL inválida:', err.message);
  }
}

// 4. Resolve SRV (Aternos) e faz teste rápido via TCP puro (3s)
async function resolveMinecraftAddress(host, defaultPort) {
  try {
    const records = await dns.resolveSrv(`_minecraft._tcp.${host}`);
    if (records && records.length > 0) {
      return { host: records[0].name, port: records[0].port };
    }
  } catch (_) {}
  return { host, port: defaultPort };
}

async function checkServerOnline(host, port) {
  const target = await resolveMinecraftAddress(host, port);

  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(3000);

    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });

    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });

    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });

    socket.connect(target.port, target.host);
  });
}

// Limpa com segurança qualquer instância anterior do bot
function cleanupBot() {
  isConnected = false;
  isConnecting = false;
  if (bot) {
    try {
      bot.removeAllListeners();
      bot.end();
    } catch (_) {}
    bot = null;
  }
}

// 5. Inicia o bot apenas quando o servidor responder ao teste TCP
function startBot() {
  if (isConnecting || isConnected) return;
  cleanupBot();
  isConnecting = true;

  const password = process.env.BOT_PASSWORD || 'SenhaForte123';
  console.log(`[Minecraft] Servidor online detectado! Entrando em ${HOST}:${MC_PORT}...`);

  let antiAfkInterval = null;

  // Timeout de segurança: se travar no meio do login por mais de 25s, libera para tentar de novo
  const connectGuard = setTimeout(() => {
    if (isConnecting && !isConnected) {
      console.log('[Minecraft] Tempo limite de conexão atingido. Resetando tentativa...');
      cleanupBot();
    }
  }, 25000);

  try {
    bot = mineflayer.createBot({
      host: HOST,
      port: MC_PORT,
      username: process.env.MC_USER || 'BotAFK',
      auth: 'offline',
      version: process.env.MC_VERSION || false,
      physicsEnabled: false,
      checkTimeoutInterval: 90 * 1000
    });
  } catch (err) {
    clearTimeout(connectGuard);
    console.log(`[Minecraft] Falha ao criar bot: ${err.message}`);
    cleanupBot();
    return;
  }

  // Workaround para Minecraft 26.3: bloqueia pacotes de posição extras após o spawn
  let sentInitialPosition = false;
  if (bot._client && bot._client.write) {
    const originalWrite = bot._client.write.bind(bot._client);
    bot._client.write = (name, params) => {
      if (name === 'position' || name === 'position_look') {
        if (sentInitialPosition) return;
        sentInitialPosition = true;
      }
      return originalWrite(name, params);
    };
  }

  bot.on('messagestr', (message) => {
    const msg = message.toLowerCase();
    if (msg.includes('/register')) {
      setTimeout(() => {
        if (bot && isConnected) bot.chat(`/register ${password} ${password}`);
      }, 1500);
    } else if (msg.includes('/login')) {
      setTimeout(() => {
        if (bot && isConnected) bot.chat(`/login ${password}`);
      }, 1500);
    }
  });

  bot.once('spawn', () => {
    clearTimeout(connectGuard);
    isConnecting = false;
    isConnected = true;
    console.log('[Minecraft] Bot conectado e pronto!');

    if (notifiedOffline && offlineSince) {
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

  let disconnectedHandled = false;
  const onDisconnect = (reason) => {
    if (disconnectedHandled) return;
    disconnectedHandled = true;

    clearTimeout(connectGuard);
    if (antiAfkInterval) clearInterval(antiAfkInterval);

    if ((isConnected || isConnecting) && !offlineSince) {
      offlineSince = Date.now();
    }

    console.log(`[Minecraft] Desconectado (${reason}).`);
    cleanupBot();
  };

  bot.on('kicked', (reason) => onDisconnect(`Expulso: ${reason}`));
  bot.on('error', (err) => onDisconnect(err.message));
  bot.on('end', () => onDisconnect('Fim da conexão'));
}

// 6. Ciclo principal a cada 15 segundos
async function monitorLoop() {
  if (isConnected || isConnecting || isChecking) return;
  isChecking = true;

  try {
    const online = await checkServerOnline(HOST, MC_PORT);

    if (online) {
      startBot();
    } else {
      if (!offlineSince) offlineSince = Date.now();

      const offlineSeconds = Math.floor((Date.now() - offlineSince) / 1000);
      console.log(`[Verificação 15s] Servidor offline (${offlineSeconds}s)...`);

      if (offlineSeconds >= 120 && !notifiedOffline) {
        notifiedOffline = true;
        sendNotification(
          'Servidor Offline',
          'O servidor está fora do ar há mais de 2 minutos. Verificando a cada 15s...',
          'error_1'
        );
      }
    }
  } catch (err) {
    console.log(`[Monitor] Erro na verificação: ${err.message}`);
  } finally {
    isChecking = false;
  }
}

// 7. Proteção global para o Render nunca derrubar o processo por erro de rede
process.on('uncaughtException', (err) => {
  console.error('[Sistema] Erro não tratado capturado:', err.message);
  cleanupBot();
});

process.on('unhandledRejection', (reason) => {
  console.error('[Sistema] Rejeição não tratada capturada:', reason);
  cleanupBot();
});

setInterval(monitorLoop, 15000);
sendNotification('Bot Iniciado', 'Monitoramento TCP a cada 15s ativado.', 'notification_1');
monitorLoop();
