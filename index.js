const mineflayer = require('mineflayer');

function createBot() {
  const bot = mineflayer.createBot({
    host: process.env.MC_HOST || 'sereleperesenha.aternos.me',
    port: parseInt(process.env.MC_PORT) || 41946,
    username: process.env.MC_USER || 'BotAFK',
    auth: 'offline', // Modo pirata / offline-mode
    version: process.env.MC_VERSION || false // Deixe false para detectar automaticamente ou defina ex: '1.20.4'
  });

  bot.on('spawn', () => {
    console.log('Bot conectado ao servidor!');

    // Simula movimento leve a cada 15 segundos para evitar kick por AFK
    setInterval(() => {
      if (!bot.entity) return;
      bot.setControlState('jump', true);
      setTimeout(() => bot.setControlState('jump', false), 500);
      bot.look(Math.random() * Math.PI * 2, 0);
    }, 15000);
  });

  bot.on('kicked', (reason) => console.log('Expulso:', reason));
  bot.on('error', (err) => console.log('Erro:', err.message));

  // Reconexão automática após 10 segundos se cair
  bot.on('end', () => {
    console.log('Desconectado. Reconectando em 10s...');
    setTimeout(createBot, 10000);
  });
}

createBot();
