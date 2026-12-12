const http = require('http');
const https = require('https');
const mineflayer = require('mineflayer');
const mc = require('minecraft-protocol');

let bot = null;
let isConnected = false;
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

// 2. Função para enviar notificação push via Webhooky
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

// 3. Ping real do protocolo Minecraft (ignora proxy falso-positivo do Aternos)
function checkMinecraftServer(host, port) {
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve({ online: false, reason: 'Timeout no ping' }), 5000);

    mc.ping({ host, port }, (err, results) => {
      clearTimeout(timeout);
      if (err || !results) {
        return resolve({ online: false, reason: err ? err.message : 'Sem resposta' });
      }
      const desc = typeof results.description === 'string'
        ? results.description
        : JSON.stringify(results.description || '');

      if (desc.toLowerCase().includes('offline') || results.players?.max === 0) {
        return resolve({ online: false, reason: 'Servidor Aternos offline' });
      }

      resolve({
        online: true,
        version: results.version?.name || 'desconhecida'
      });
    });
  });
}

// 4. Inicia o bot apenas quando o servidor Minecraft responder online de verdade
function startBot() {
  if (bot) {
    try {
      bot.removeAllListeners();
      bot.end();
    } catch (_) {}
    bot = null;
  }

  const password = process.env.BOT_PASSWORD || 'SenhaForte123';
  console.log(`[Minecraft] Entrando em ${HOST}:${MC_PORT}...`);

  bot = mineflayer.createBot({
    host: HOST,
    port: MC_PORT,
    username: process.env.MC_USER || 'BotAFK',
    auth: 'offline',
    version: process.env.MC_VERSION || false,
    physicsEnabled: true, // Ativa gravidade para o bot não ficar flutuando no ar (Y=105)
    checkTimeoutInterval: 90 * 1000
  });

  // Permite até 25 pacotes de posição para o bot cair até o chão e depois trava para evitar kick da 26.3
  let positionPackets = 0;
  let authSent = false;
  const originalWrite = bot._client.write.bind(bot._client);
  bot._client.write = (name, params) => {
    if (name === 'position' || name === 'position_look') {
      positionPackets++;
      if (positionPackets > 25) {
        bot.physicsEnabled = false;
        return;
      }
    }
    return originalWrite(name, params);
  };

  let antiAfkInterval = null;

  // Detecta mensagens do EasyAuth no chat e exibe no log para diagnóstico
  bot.on('messagestr', (message) => {
    const cleanMsg = message.trim();
    if (cleanMsg) console.log(`[Chat] ${cleanMsg}`);

    const msg = cleanMsg.toLowerCase();
    if (msg.includes('/register')) {
      authSent = true;
      setTimeout(() => bot.chat(`/register ${password} ${password}`), 1500);
    } else if (msg.includes('/login')) {
      authSent = true;
      setTimeout(() => bot.chat(`/login ${password}`), 1500);
    }
  });

  bot.on('spawn', () => {
    isConnected = true;
    positionPackets = 0;
    bot.physicsEnabled = true;
    console.log('[Minecraft] Bot conectado e pronto!');

    // Fallback de segurança: se o EasyAuth não disparar mensagem detectável em 3s, tenta logar/registrar
    setTimeout(() => {
      if (!authSent && isConnected && bot) {
        bot.chat(`/login ${password}`);
        setTimeout(() => {
          if (isConnected && bot) bot.chat(`/register ${password} ${password}`);
        }, 1500);
      }
    }, 3000);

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

  const onDisconnect = (reason) => {
    if (antiAfkInterval) clearInterval(antiAfkInterval);
    if (isConnected && !offlineSince) {
      offlineSince = Date.now();
    }
    isConnected = false;
    console.log(`[Minecraft] Desconectado (${reason}).`);
  };

  bot.on('kicked', (reason) => onDisconnect(`Expulso: ${JSON.stringify(reason)}`));
  bot.on('error', (err) => onDisconnect(err.message));
  bot.on('end', () => onDisconnect('Fim da conexão'));
}

// 5. Ciclo principal a cada 15 segundos
async function monitorLoop() {
  if (isConnected || isChecking) return;
  isChecking = true;

  try {
    const status = await checkMinecraftServer(HOST, MC_PORT);

    if (status.online) {
      console.log(`[Ping MC] Online (Versão: ${status.version}). Conectando...`);
      startBot();
    } else {
      if (!offlineSince) offlineSince = Date.now();

      const offlineSeconds = Math.floor((Date.now() - offlineSince) / 1000);
      console.log(`[Verificação 15s] Servidor offline (${offlineSeconds}s) - ${status.reason}`);

      if (offlineSeconds >= 120 && !notifiedOffline) {
        notifiedOffline = true;
        sendNotification(
          'Servidor Offline',
          'O servidor está fora do ar há mais de 2 minutos. Verificando a cada 15s...',
          'error_1'
        );
      }
    }
  } finally {
    isChecking = false;
  }
}

setInterval(monitorLoop, 15000);
sendNotification('Bot Iniciado', 'Monitoramento MC a cada 15s ativado.', 'notification_1');
monitorLoop();
