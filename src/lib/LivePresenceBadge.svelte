<script lang="ts">
	import { onMount } from 'svelte';
	import { createAbortSignal } from '@naufalrf/http';

	export let socketUrl = 'ws://localhost:3006/ws';

	type Status = 'connecting' | 'connected' | 'disconnected';
	type PresenceParticipant = {
		id: string;
		roomId: string;
		name: string;
		color: string;
		x: number;
		y: number;
		isTouching: boolean;
		pageLabel: string;
		sectionLabel: string | null;
	};
	type PresenceMessage =
		| { type: 'welcome'; payload: { selfId: string; roomId: string } }
		| { type: 'overview'; payload: { participants: PresenceParticipant[] } }
		| { type: 'pong' }
		| { type: 'rejoin' };

	const HEARTBEAT_MS = 5000;
	const HEARTBEAT_TIMEOUT_MS = 20000;
	const RECONNECT_DELAY_MS = 5000;
	const HEALTHCHECK_TIMEOUT_MS = 1500;
	const SHARED_GUEST_KEY = 'portfolio-live-presence-guest';
	const CLIENT_ID_KEY = 'portfolio-live-presence-client-id';

	let status: Status = 'disconnected';
	let participants: PresenceParticipant[] = [];
	let documentWidth = 0;
	let documentHeight = 0;
	let scrollX = 0;
	let scrollY = 0;
	let selfId: string | null = null;
	let isOpen = false;
	let socket: WebSocket | null = null;
	let heartbeatId: ReturnType<typeof setInterval> | null = null;
	let reconnectId: ReturnType<typeof setTimeout> | null = null;
	let shouldReconnect = false;
	let disposed = false;
	let connectAttempt = 0;
	let lastPongAt = 0;
	let clientId = '';
	let lastMoveAt = 0;

	function getSocketUrl(url: string) {
		return url.trim() || 'ws://localhost:3006/ws';
	}

	function getHealthUrl(url: string) {
		try {
			const normalized = getSocketUrl(url);
			const base = normalized.replace(/^ws(s?):\/\//, (_match, secure) =>
				secure ? 'https://' : 'http://'
			);
			return base.replace(/\/ws(?:\?.*)?$/, '/health');
		} catch {
			return null;
		}
	}

	function getClientId() {
		try {
			const existing = sessionStorage.getItem(CLIENT_ID_KEY);
			if (existing) return existing;
			const id = crypto.randomUUID();
			sessionStorage.setItem(CLIENT_ID_KEY, id);
			return id;
		} catch {
			return crypto.randomUUID();
		}
	}

	function hashString(value: string) {
		return Array.from(value).reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) >>> 0, 7);
	}

	function getColorFromSeed(seed: string) {
		const palette = ['var(--teal)', '#0f8577', '#f2a64c', '#b5701e', '#14b8a6', '#0ea5e9'];
		return palette[hashString(seed) % palette.length] || 'var(--teal)';
	}

	function resolveIdentity() {
		try {
			const raw = localStorage.getItem(SHARED_GUEST_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as { id?: string; name?: string; color?: string };
				if (parsed.id && parsed.name && parsed.color) {
					return { id: parsed.id, name: parsed.name, color: parsed.color };
				}
			}
		} catch {
			// Use a fresh guest identity when browser storage is unavailable or malformed.
		}

		const alias = `Guest_${Math.random().toString(36).slice(2, 6)}`;
		const identity = {
			id: `guest:${alias.toLowerCase()}`,
			name: alias,
			color: getColorFromSeed(alias)
		};
		localStorage.setItem(SHARED_GUEST_KEY, JSON.stringify(identity));
		return identity;
	}

	const identity =
		typeof window === 'undefined'
			? { id: 'guest:ngl', name: 'Guest_ngl', color: 'var(--teal)' }
			: resolveIdentity();

	function clearTimers() {
		if (heartbeatId) {
			clearInterval(heartbeatId);
			heartbeatId = null;
		}
		if (reconnectId) {
			clearTimeout(reconnectId);
			reconnectId = null;
		}
	}

	function scheduleReconnect() {
		clearTimers();
		if (disposed || !shouldReconnect || reconnectId) return;
		reconnectId = setTimeout(() => {
			reconnectId = null;
			void connect();
		}, RECONNECT_DELAY_MS);
	}

	function sendJoin(activeSocket: WebSocket) {
		activeSocket.send(
			JSON.stringify({
				type: 'join',
				payload: {
					roomId: 'ngl-home',
					clientId,
					name: identity.name,
					color: identity.color,
					x: 0.5,
					y: 0.5,
					isTouching: false,
					pagePath: '/ngl',
					pageLabel: 'NGL',
					sectionId: null,
					sectionLabel: null
				}
			})
		);
	}

	async function connect() {
		if (disposed || !shouldReconnect) return;
		const attempt = ++connectAttempt;
		clearTimers();
		status = 'connecting';

		const healthUrl = getHealthUrl(socketUrl);
		if (healthUrl) {
			const { signal, cleanup } = createAbortSignal(HEALTHCHECK_TIMEOUT_MS);
			try {
				const response = await fetch(healthUrl, {
					method: 'GET',
					signal,
					cache: 'no-store'
				});
				if (!response.ok) {
					throw new Error(`Presence health check failed with status ${response.status}`);
				}
			} catch {
				if (!disposed && attempt === connectAttempt && shouldReconnect) {
					status = 'disconnected';
					scheduleReconnect();
				}
				return;
			} finally {
				cleanup();
			}
		}

		if (disposed || attempt !== connectAttempt || !shouldReconnect) return;

		const activeSocket = new WebSocket(getSocketUrl(socketUrl));
		socket = activeSocket;

		activeSocket.addEventListener('open', () => {
			if (disposed || attempt !== connectAttempt || socket !== activeSocket) return;
			status = 'connected';
			lastPongAt = Date.now();
			sendJoin(activeSocket);

			heartbeatId = setInterval(() => {
				if (disposed || attempt !== connectAttempt || socket !== activeSocket) return;
				if (Date.now() - lastPongAt > HEARTBEAT_TIMEOUT_MS) {
					activeSocket.close(4000, 'Heartbeat timeout');
					return;
				}
				activeSocket.send(JSON.stringify({ type: 'ping' }));
			}, HEARTBEAT_MS);
		});

		activeSocket.addEventListener('message', (event) => {
			if (disposed || attempt !== connectAttempt || socket !== activeSocket) return;
			try {
				const message = JSON.parse(String(event.data)) as PresenceMessage;
				if (message.type === 'pong') {
					lastPongAt = Date.now();
					return;
				}
				if (message.type === 'rejoin') {
					sendJoin(activeSocket);
					return;
				}
				if (message.type === 'welcome') {
					selfId = message.payload.selfId;
					return;
				}
				if (message.type === 'overview') {
					participants = message.payload.participants
						.slice()
						.sort((a, b) => a.pageLabel.localeCompare(b.pageLabel) || a.name.localeCompare(b.name));
				}
			} catch {
				// Ignore malformed or unsupported presence messages.
			}
		});

		activeSocket.addEventListener('close', () => {
			if (disposed || attempt !== connectAttempt || socket !== activeSocket) return;
			status = 'disconnected';
			socket = null;
			scheduleReconnect();
		});

		activeSocket.addEventListener('error', () => {
			if (disposed || attempt !== connectAttempt || socket !== activeSocket) return;
			status = 'disconnected';
			activeSocket.close();
		});
	}

	function updateMetrics() {
		documentWidth = Math.max(
			document.documentElement.scrollWidth,
			document.body.scrollWidth,
			window.innerWidth
		);
		documentHeight = Math.max(
			document.documentElement.scrollHeight,
			document.body.scrollHeight,
			window.innerHeight
		);
		scrollX = window.scrollX;
		scrollY = window.scrollY;
	}

	function sendMove(clientX: number, clientY: number, isTouching: boolean) {
		if (!socket || socket.readyState !== WebSocket.OPEN) return;
		const now = performance.now();
		if (now - lastMoveAt < 60) return;
		lastMoveAt = now;
		const width = Math.max(document.documentElement.scrollWidth, window.innerWidth);
		const height = Math.max(document.documentElement.scrollHeight, window.innerHeight);
		socket.send(
			JSON.stringify({
				type: 'move',
				payload: {
					x: Math.min(1, Math.max(0, (clientX + window.scrollX) / width)),
					y: Math.min(1, Math.max(0, (clientY + window.scrollY) / height)),
					isTouching,
					sectionId: null,
					sectionLabel: null
				}
			})
		);
	}

	function handlePointerMove(event: PointerEvent) {
		sendMove(event.clientX, event.clientY, event.pointerType !== 'mouse');
	}

	function handlePointerDown(event: PointerEvent) {
		sendMove(event.clientX, event.clientY, event.pointerType !== 'mouse');
	}

	function handleTouchMove(event: TouchEvent) {
		const touch = event.touches[0];
		if (touch) sendMove(touch.clientX, touch.clientY, true);
	}

	onMount(() => {
		disposed = false;
		shouldReconnect = true;
		clientId = getClientId();
		updateMetrics();
		window.addEventListener('resize', updateMetrics, { passive: true });
		window.addEventListener('scroll', updateMetrics, { passive: true });
		window.addEventListener('pointermove', handlePointerMove, { passive: true });
		window.addEventListener('pointerdown', handlePointerDown, { passive: true });
		window.addEventListener('touchmove', handleTouchMove, { passive: true });
		void connect();

		return () => {
			disposed = true;
			connectAttempt += 1;
			shouldReconnect = false;
			clearTimers();
			window.removeEventListener('resize', updateMetrics);
			window.removeEventListener('scroll', updateMetrics);
			window.removeEventListener('pointermove', handlePointerMove);
			window.removeEventListener('pointerdown', handlePointerDown);
			window.removeEventListener('touchmove', handleTouchMove);
			const activeSocket = socket;
			socket = null;
			if (activeSocket?.readyState === WebSocket.OPEN) {
				activeSocket.send(JSON.stringify({ type: 'leave' }));
			}
			activeSocket?.close();
		};
	});
</script>

<div class="pointer-events-none fixed inset-0 z-[45] overflow-hidden" aria-hidden="true">
	{#each participants.filter((participant) => participant.roomId === 'ngl-home') as participant (participant.id)}
		<div
			class="absolute left-0 top-0 transition-transform duration-75 ease-out"
			style={`transform:translate3d(${participant.x * Math.max(documentWidth, 1) - scrollX}px,${participant.y * Math.max(documentHeight, 1) - scrollY}px,0)`}
		>
			<div class="relative -translate-x-1/2 -translate-y-1/2">
				<span
					class="absolute -inset-2 rounded-full blur-md"
					style={`background:${participant.color};opacity:0.32`}
				></span>
				<svg class="relative h-6 w-6 drop-shadow" viewBox="0 0 24 24" aria-hidden="true">
					<path
						d="M12 2 L14.3 9.7 L22 12 L14.3 14.3 L12 22 L9.7 14.3 L2 12 L9.7 9.7 Z"
						fill={participant.color}
					></path>
					<circle cx="12" cy="12" r="1.6" fill="white"></circle>
				</svg>
				<span
					class="ml-4 whitespace-nowrap rounded-full border bg-[var(--bg-card)] px-2 py-1 text-[10px] font-semibold text-[var(--text-primary)] shadow"
					style={`border-color:${participant.color}`}
				>
					{participant.name}
				</span>
			</div>
		</div>
	{/each}
</div>

<div
	class="fixed right-4 top-5 z-[52] flex justify-end px-4 md:right-6 md:top-6 md:px-0 lg:left-6 lg:right-auto lg:top-auto lg:bottom-8"
>
	<div class="pointer-events-auto flex flex-col items-end gap-3 lg:items-start">
		<button
			type="button"
			on:click={() => (isOpen = !isOpen)}
			class="inline-flex max-w-[calc(100vw-2.5rem)] items-center justify-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--text-secondary)] shadow-[0_4px_15px_-8px_rgba(0,0,0,0.4)] transition-transform duration-200 hover:-translate-y-0.5 md:max-w-[260px] md:px-4 md:py-2 md:text-[11px]"
		>
			<span
				class="inline-flex items-center gap-2 rounded-full bg-[var(--bg-elevated)] px-2 py-1 shadow-[inset_0_2px_10px_rgba(0,0,0,0.3)] md:px-2.5"
			>
				<span
					class={`h-2.5 w-2.5 rounded-full ${status === 'connected' ? 'bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.75)]' : status === 'connecting' ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.65)]' : 'bg-slate-500 shadow-none'}`}
				></span>
				<span class="md:hidden">{participants.length} Online</span>
				<span class="hidden md:inline">{participants.length} Online</span>
			</span>
		</button>

		{#if isOpen}
			<div
				class="w-[min(92vw,360px)] rounded-[24px] border border-[var(--border)] bg-[var(--bg-card)] p-3 shadow-[0_8px_30px_-12px_rgba(0,0,0,0.5)]"
			>
				<div class="mb-2 flex items-center justify-between px-1">
					<div>
						<p class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
							Live now
						</p>
						<p class="text-sm font-semibold text-[var(--text-primary)]">
							Shared portfolio presence
						</p>
					</div>
					<span
						class="rounded-full bg-[var(--bg-elevated)] px-2.5 py-1 text-[10px] font-semibold text-[var(--teal)] shadow-[inset_0_2px_10px_rgba(0,0,0,0.3)]"
						>{participants.length}</span
					>
				</div>

				<div class="max-h-[40vh] space-y-2 overflow-y-auto pr-1">
					{#each participants as participant (participant.id + participant.pageLabel)}
						<div
							class="flex items-start justify-between gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2.5 shadow-[0_4px_15px_-8px_rgba(0,0,0,0.4)]"
						>
							<div class="min-w-0">
								<div class="flex items-center gap-2">
									<span class="h-2.5 w-2.5 rounded-full" style={`background:${participant.color}`}
									></span>
									<p class="truncate text-sm font-semibold text-[var(--text-primary)]">
										{participant.name}
									</p>
								</div>
								<p
									class="mt-1 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--text-tertiary)]"
								>
									{participant.pageLabel}
								</p>
								<p class="mt-1 text-xs text-[var(--text-secondary)]">
									{participant.sectionLabel || 'Browsing page'}
								</p>
							</div>
							{#if participant.id === selfId}
								<span
									class="shrink-0 rounded-full bg-[var(--teal-soft)] px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--teal)]"
									>Here</span
								>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>
