import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createProxyApi } from './serve.mjs';

function listen(server) {
	return new Promise((resolve) => {
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			resolve(`http://127.0.0.1:${address.port}`);
		});
	});
}

function close(server) {
	return new Promise((resolve) => server.close(() => resolve()));
}

test('proxyApi encaminha payload de 3 MB em streaming sem retornar 413', async () => {
	const upstream = createServer((req, res) => {
		let receivedBytes = 0;
		req.on('data', (chunk) => {
			receivedBytes += chunk.length;
		});
		req.on('end', () => {
			res.writeHead(200, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ receivedBytes, method: req.method, url: req.url }));
		});
	});

	const upstreamUrl = await listen(upstream);
	const proxy = createServer(createProxyApi([new URL(upstreamUrl)]));
	const proxyUrl = await listen(proxy);

	try {
		const payloadSize = 3 * 1024 * 1024;
		const payload = Buffer.alloc(payloadSize, 0x41);

		const response = await fetch(`${proxyUrl}/api/v1/auth/me/avatar`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/octet-stream' },
			body: payload,
		});

		assert.equal(response.status, 200);
		const json = await response.json();
		assert.equal(json.receivedBytes, payloadSize);
		assert.equal(json.method, 'PUT');
		assert.equal(json.url, '/api/v1/auth/me/avatar');
	} finally {
		await close(proxy);
		await close(upstream);
	}
});

test('proxyApi responde 502 API_UNAVAILABLE quando o upstream está fora do ar', async () => {
	const deadServer = createServer();
	const deadUrl = await listen(deadServer);
	await close(deadServer);

	const proxy = createServer(createProxyApi([new URL(deadUrl)]));
	const proxyUrl = await listen(proxy);

	try {
		const response = await fetch(`${proxyUrl}/api/v1/health`);
		assert.equal(response.status, 502);
		const json = await response.json();
		assert.equal(json.error?.code, 'API_UNAVAILABLE');
	} finally {
		await close(proxy);
	}
});
