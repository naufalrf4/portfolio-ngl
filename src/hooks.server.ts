import type { Handle } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { createLogger, createLogShipper } from '@naufalrf/http';
import type { LogEntryInput } from '@naufalrf/contracts';

const adminApiUrl = env.ADMIN_API_URL ?? 'http://localhost:3001';
const adminInternalApiToken =
	env.ADMIN_INTERNAL_API_TOKEN?.trim() || env.ADMIN_SERVICE_TOKEN?.trim() || '';
const presenceSocketUrl = new URL(
	publicEnv.PUBLIC_CURSOR_WS_URL?.trim() || 'ws://localhost:3006/ws'
);
const presenceSocketHttpSource =
	presenceSocketUrl.protocol === 'wss:'
		? `https://${presenceSocketUrl.host}`
		: `http://${presenceSocketUrl.host}`;

function createNglApiSink(): ((entry: LogEntryInput) => void) | undefined {
	if (!adminInternalApiToken) return undefined;
	const shipper = createLogShipper({
		endpoint: `${adminApiUrl}/api/v1/internal/logs`,
		token: adminInternalApiToken
	});
	return (entry) => shipper.enqueue(entry);
}

export const logger = createLogger({
	service: 'ngl-svelte',
	sink: createNglApiSink()
});

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	if (
		(event.request.method !== 'GET' && event.request.method !== 'HEAD') ||
		event.url.pathname !== '/' ||
		!response.ok ||
		!response.headers.get('content-type')?.startsWith('text/html')
	) {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow');
	}
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
	response.headers.set(
		'Content-Security-Policy',
		`default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://www.googletagmanager.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; form-action 'self'; img-src 'self' data: https://assets.naufalrf.net https://challenges.cloudflare.com https://www.google-analytics.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com https://www.google-analytics.com https://region1.google-analytics.com ${presenceSocketHttpSource} ${presenceSocketUrl.origin};`
	);
	return response;
};
