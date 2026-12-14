/*
 * Service worker do aviso no aparelho — NetProfissionais.
 *
 * Escopo: raiz do site (`/sw.js`, `Service-Worker-Allowed: /`).
 *
 * Só cuida de push: **não** intercepta `fetch` nem guarda cache — a aplicação
 * continua buscando tudo na rede, e o service worker existe porque o navegador
 * exige um worker ativo para entregar o aviso (e porque o iOS 18.4+ usa o
 * mesmo arquivo como caminho alternativo do push declarativo).
 */

self.addEventListener("install", () => {
  // Assume o controle na primeira instalação, sem esperar todas as abas.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/**
 * Aviso recebido.
 *
 * O backend envia sempre o formato **declarativo** (`web_push: 8030`): o
 * iOS 18.4+ mostra o aviso sozinho e este handler nem chega a rodar. Nos outros
 * navegadores a mesma mensagem cai aqui, e o `notification` é lido do payload.
 *
 * `showNotification` é obrigatório em **todo** push: sem ele o Safari
 * entende que o site abusou do recurso e revoga a permissão.
 */
/**
 * Aplica o selo do ícone do app com a quantidade de não lidas.
 *
 * O valor vem do servidor (absoluto, nunca incremento): push pode chegar fora
 * de ordem ou duplicado. Uma falha do selo não pode derrubar o aviso.
 */
async function aplicarSelo(valor) {
  try {
    if (!("setAppBadge" in self.navigator)) return;

    const quantidade = Number(valor);

    if (Number.isFinite(quantidade) && quantidade > 0) {
      await self.navigator.setAppBadge(quantidade);
    } else {
      await self.navigator.clearAppBadge();
    }
  } catch {
    // Sem selo, mas com aviso entregue.
  }
}

self.addEventListener("push", (event) => {
  let dados = null;

  try {
    dados = event.data ? event.data.json() : null;
  } catch {
    dados = null;
  }

  const aviso = dados && typeof dados === "object" ? dados.notification : null;
  const titulo = (aviso && aviso.title) || (dados && dados.title) || "NetProfissionais";
  const corpo = (aviso && aviso.body) || (dados && dados.body) || "";
  const destino =
    (aviso && aviso.navigate) || (dados && dados.url) || "/notificacoes";

  const opcoes = {
    body: corpo,
    tag: (aviso && aviso.tag) || "netprofissional",
    // Ícone grande: o logo com fundo transparente. O `?v=` evita que o
    // navegador sirva a versão antiga do arquivo, que ficava em cache.
    icon: "/icons/icon-192.png?v=2",
    // Selo do Android: silhueta branca sobre transparente — o sistema
    // aplica a cor. Um ícone colorido aqui vira um quadrado branco.
    badge: "/icons/badge-96.png?v=1",
    // Vibração no Android (o iPhone ignora). O som em si é do sistema: não
    // existe som personalizado para aviso web — ele vem do canal de
    // notificação que o Android cria para o site.
    vibrate: [200, 100, 200],
    data: { url: destino },
  };

  event.waitUntil(
    (async () => {
      // Aviso primeiro, selo depois: o WebKit registra o valor do selo no
      // evento e o aplica sozinho — mas só se a notificação for mostrada.
      await self.registration.showNotification(titulo, opcoes);
      await aplicarSelo(dados && dados.app_badge);
    })(),
  );
});

/**
 * Clique no aviso: fecha o balão e leva para o destino.
 *
 * Se já existe uma aba do app aberta, ela é focada e navega; senão, uma nova
 * janela é aberta.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const destino =
    (event.notification.data && event.notification.data.url) || "/notificacoes";

  event.waitUntil(
    (async () => {
      const clientes = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });

      for (const cliente of clientes) {
        if (new URL(cliente.url).origin !== self.location.origin) {
          continue;
        }

        await cliente.focus();

        try {
          await cliente.navigate(destino);
        } catch {
          // Aba sem permissão de navegação: o foco já é o melhor que dá.
        }

        return;
      }

      await self.clients.openWindow(destino);
    })(),
  );
});
