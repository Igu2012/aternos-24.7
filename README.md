# Minecraft AFK Bot (Render + GitHub Actions + Webhooky)

Bot em Node.js (`mineflayer`) para manter servidores de Minecraft Java (*offline-mode*) ativos, com suporte a autenticação automática (**EasyAuth / AuthMe**), detecção TCP leve a cada 15 segundos, notificações push no celular (**Webhooky**) e sistema anti-hibernação via **GitHub Actions**.

---

## 1. Estrutura do Projeto

```text
├── .github/
│   └── workflows/
│       └── keep-alive.yml   # Ping automático a cada 5 min para o Render não hibernar
├── index.js                 # Código principal do bot, servidor HTTP e notificações
├── package.json             # Dependências e script de inicialização
├── render.yaml              # Configuração automática (Blueprint) do Render
└── README.md                # Instruções de configuração
```

---

## 2. Como configurar as notificações no celular (Webhooky)

1. Instale o aplicativo **Webhooky** na Google Play Store ou App Store.
2. Abra o aplicativo e copie a **URL do endpoint** gerada (exemplo: `https://webhooky.app`).
3. Guarde essa URL para preencher a variável `WEBHOOK_URL` no painel do Render.

---

## 3. Como hospedar no Render

1. Suba todos os arquivos deste repositório para a sua conta no **GitHub**.
2. Acesse o painel do [Render](https://render.com) e clique em **New + > Web Service** (ou **Blueprint**).
3. Conecte este repositório do GitHub e configure:
   * **Build Command:** `npm install`
   * **Start Command:** `npm start`
   * **Instance Type:** `Free`
4. Na aba **Environment**, adicione as seguintes variáveis:

| Variável | Exemplo / Valor | Descrição |
| :--- | :--- | :--- |
| `MC_HOST` | `seu-servidor.aternos.me` | Endereço IP ou domínio do servidor (sem a porta) |
| `MC_PORT` | `25565` | Porta do servidor Minecraft |
| `MC_USER` | `BotAFK` | Nickname do bot no servidor |
| `BOT_PASSWORD` | `SuaSenhaForte123` | Senha usada no `/register` e `/login` |
| `MC_VERSION` | `26.1` | Versão do protocolo usada pelo bot |
| `WEBHOOK_URL` | `https://webhooky.app...` | URL do Webhooky para alertas de queda e retorno |
| `RENDER_EXTERNAL_URL` | `https://onrender.com` | URL pública gerada pelo Render para o seu serviço |

5. Após o deploy concluir e aparecer **Live**, copie a URL pública gerada no topo da página do Render (ex.: `https://onrender.com`).

---

## 4. Como configurar o GitHub Actions (Anti-Hibernação)

O plano gratuito do Render suspende serviços web após 15 minutos sem tráfego HTTP externo. O workflow `.github/workflows/keep-alive.yml` evita isso enviando um ping para `/health` a cada 5 minutos.

1. No seu repositório do **GitHub**, acesse a aba **Settings** (Configurações).
2. No menu lateral esquerdo, clique em **Secrets and variables > Actions**.
3. Acesse a aba **Variables** e clique em **New repository variable**.
4. Preencha os campos:
   * **Name:** `RENDER_URL`
   * **Value:** `https://onrender.com` *(cole a URL do seu Render sem barra `/` no final)*
5. Clique em **Add variable**.

### Como testar o workflow na hora
1. Vá até a aba **Actions** no topo do repositório do GitHub.
2. Selecione **Keep Render Alive** no menu lateral esquerdo.
3. Clique em **Run workflow** > **Run workflow**.
4. Aguarde alguns segundos e verifique se a execução ficou verde com a mensagem `Resposta do Render: 200`.
