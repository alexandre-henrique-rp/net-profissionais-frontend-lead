// Servidor estático mínimo para o build SPA (sem dependências).
// Sobe com `node deploy/serve.mjs`, porta via env PORT (padrão 3001).
// Rotas que não casam com arquivo existente caem no index.html
// (roteamento client-side do TanStack Router).

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve('dist');
const assetsDir = join(root, 'assets');
const port = Number(process.env.PORT ?? 3001);

// Proxy same-origin de /api/* para o backend (rede Docker compartilhada).
// Tenta os upstreams em ordem em caso de falha de conexão — durante o
// recreate do deploy o serviço `api` fica alguns segundos fora do ar.
const upstreams = (process.env.API_UPSTREAMS ?? 'http://api:3000')
	.split(',')
	.map((u) => new URL(u.trim()));

const parsedMaxBody = Number(process.env.MAX_BODY_BYTES ?? 0);
const maxBodyBytes =
	Number.isFinite(parsedMaxBody) && parsedMaxBody > 0 ? parsedMaxBody : 0;

function sendApiUnavailable(res) {
	if (res.headersSent) {
		res.destroy();
		return;
	}
	res.writeHead(502, { 'Content-Type': 'application/json' });
	res.end('{"success":false,"error":{"code":"API_UNAVAILABLE","message":"API indisponível"}}');
}

function sendToUpstream(targets, req, res, body, index) {
	const target = targets[index];
	if (!target) {
		sendApiUnavailable(res);
		return;
	}
	const isSse = String(req.headers.accept ?? '').includes('text/event-stream');
	const upstream = request(
		{
			hostname: target.hostname,
			port: target.port,
			path: req.url,
			method: req.method,
			headers: {
				...req.headers,
				host: target.host,
				'content-length': body.length,
			},
			timeout: isSse ? 0 : 60000,
		},
		(reply) => {
			res.writeHead(reply.statusCode ?? 502, reply.headers);
			reply.pipe(res);
		},
	);
	upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
	upstream.on('error', () => sendToUpstream(targets, req, res, body, index + 1));
	upstream.end(body);
}

/**
 * Cria o handler de proxy reverso para `/api/*`.
 *
 * Com um único upstream (padrão em produção), faz streaming direto sem buffer
 * em memória e sem teto fixo de tamanho — uploads grandes chegam intactos ao
 * backend. Com múltiplos upstreams, mantém buffering para retry entre slots
 * (e só aplica limite se `MAX_BODY_BYTES` for definido explicitamente).
 */
export function createProxyApi(targets = upstreams, bodyLimit = maxBodyBytes) {
	return function handleProxyApi(req, res) {
		if (targets.length === 1) {
			const target = targets[0];
			const isSse = String(req.headers.accept ?? '').includes('text/event-stream');
			const upstream = request(
				{
					hostname: target.hostname,
					port: target.port,
					path: req.url,
					method: req.method,
					headers: {
						...req.headers,
						host: target.host,
					},
					timeout: isSse ? 0 : 60000,
				},
				(reply) => {
					res.writeHead(reply.statusCode ?? 502, reply.headers);
					reply.pipe(res);
				},
			);

			upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
			upstream.on('error', () => sendApiUnavailable(res));
			res.on('close', () => {
				if (!res.writableEnded) {
					upstream.destroy();
				}
			});
			req.on('error', () => upstream.destroy());
			req.pipe(upstream);
			return;
		}

		// O corpo é lido antes de proxiar: assim uma tentativa de retry para o
		// outro slot envia o payload inteiro, nunca um stream meio consumido.
		const chunks = [];
		let size = 0;
		let aborted = false;
		req.on('data', (chunk) => {
			if (aborted) return;
			size += chunk.length;
			if (bodyLimit > 0 && size > bodyLimit) {
				aborted = true;
				if (!res.headersSent) {
					res.writeHead(413).end();
				} else {
					res.destroy();
				}
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on('end', () => {
			if (aborted) return;
			sendToUpstream(targets, req, res, Buffer.concat(chunks), 0);
		});
		req.on('error', () => {
			aborted = true;
			res.destroy();
		});
	};
}

const proxyApi = createProxyApi(upstreams);

const types = {
	'.css': 'text/css; charset=utf-8',
	'.html': 'text/html; charset=utf-8',
	'.ico': 'image/x-icon',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.js': 'text/javascript; charset=utf-8',
	'.json': 'application/json',
	'.map': 'application/json',
	'.mjs': 'text/javascript; charset=utf-8',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.ttf': 'font/ttf',
	'.txt': 'text/plain; charset=utf-8',
	'.webmanifest': 'application/manifest+json',
	'.webp': 'image/webp',
	'.woff': 'font/woff',
	'.woff2': 'font/woff2',
};

/** Link do manifesto do app — só entra no HTML de quem está logado. */
const MANIFEST_LINK = '<link rel="manifest" href="/manifest.webmanifest" />';

/**
 * A pessoa tem sessão válida?
 *
 * Sem sessão, o `index.html` sai **sem** o manifesto: sem manifesto o
 * navegador não oferece instalação, então quem não entrou na conta não
 * consegue instalar o app. A checagem é feita na API e **falha fechada**: se a
 * API não responder, o manifesto não entra.
 */
async function sessaoAtiva(req) {
	const cookie = req.headers.cookie ?? '';

	if (!cookie.includes('np_session=')) {
		return false;
	}

	try {
		const resposta = await fetch(`${upstreams[0].origin}/api/v1/auth/me`, {
			headers: { cookie },
			signal: AbortSignal.timeout(2000),
		});

		return resposta.ok;
	} catch {
		return false;
	}
}

const server = createServer(async (req, res) => {
	const pathname = decodeURIComponent((req.url ?? '/').split('?')[0]);

	if (pathname === '/api' || pathname.startsWith('/api/')) {
		proxyApi(req, res);
		return;
	}

	let file = normalize(join(root, pathname));

	if (file !== root && !file.startsWith(root + sep)) {
		res.writeHead(403).end();
		return;
	}
	if (!existsSync(file) || statSync(file).isDirectory()) {
		file = join(root, 'index.html');
	}

	const headers = { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' };
	if (file.startsWith(assetsDir + sep)) {
		headers['Cache-Control'] = 'public, max-age=31536000, immutable';
	} else if (file.endsWith('index.html')) {
		headers['Cache-Control'] = 'no-cache';
	} else if (file.endsWith(`${sep}sw.js`)) {
		// O service worker nunca pode ficar preso em cache: um worker velho
		// continuaria tratando o push depois de uma atualização.
		headers['Cache-Control'] = 'no-cache';
		headers['Service-Worker-Allowed'] = '/';
	} else if (file.endsWith(`${sep}manifest.webmanifest`)) {
		headers['Cache-Control'] = 'no-cache';
	} else if (file.endsWith(`${sep}push-admin.html`)) {
		headers['Cache-Control'] = 'no-cache';
	}

	if (file.endsWith('index.html')) {
		// O manifesto é o que torna o site instalável: ele só entra no HTML de
		// quem tem sessão válida.
		const html = readFileSync(file, 'utf8');
		const comSessao = await sessaoAtiva(req);

		res.writeHead(200, headers);
		res.end(comSessao ? html.replace('</head>', `  ${MANIFEST_LINK}\n  </head>`) : html);
		return;
	}

	if (file.endsWith(`${sep}push-admin.html`)) {
		// A página de envio usa a base da API configurada no servidor. Sem
		// nada configurado, a página cai no mesmo domínio (`/api/v1`).
		const base = (process.env.PUBLIC_API_BASE_URL || process.env.VITE_API_URL || '')
			.replace(/\/+$/, '');
		const html = readFileSync(file, 'utf8');
		const script = `<script>window.__NP_API_BASE__=${JSON.stringify(base)};</script>`;

		res.writeHead(200, headers);
		res.end(html.replace('</head>', `  ${script}\n  </head>`));
		return;
	}

	res.writeHead(200, headers);
	createReadStream(file).pipe(res);
});

const isEntrypoint =
	process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
	server.listen(port, () => {
		console.log(`SPA servindo ${root} na porta ${port}`);
	});
}
