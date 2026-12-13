<script lang="ts">
	import { page } from '$app/state';
	import { env } from '$env/dynamic/public';
	import LivePresenceBadge from '$lib/LivePresenceBadge.svelte';
	import ThemeToggler from '$lib/ThemeToggler.svelte';
	import '../app.css';

	const title = 'Send an anonymous message to Naufal Rizqullah Firdaus';
	const description =
		'Ask Naufal Rizqullah Firdaus a question or share feedback anonymously. You can write up to 500 characters.';
	const canonicalUrl = 'https://ngl.naufalrf.net/';
	const isPublicPage = $derived(
		!page.error &&
			page.form == null &&
			page.url.pathname === '/' &&
			page.status >= 200 &&
			page.status < 300
	);
	const gaMeasurementId = env.PUBLIC_GA_MEASUREMENT_ID ?? '';
	const livePresenceSocketUrl = env.PUBLIC_CURSOR_WS_URL ?? 'ws://localhost:3006/ws';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href="/favicon.ico" sizes="any" />
	<meta name="robots" content={isPublicPage ? 'index, follow' : 'noindex, nofollow'} />
	{#if page.error || page.status >= 400}
		<title>{page.status} | NaufalRF NGL</title>
	{:else if isPublicPage}
		<title>{title}</title>
		<meta name="description" content={description} />
		<meta name="author" content="Naufal Rizqullah Firdaus" />
		<link rel="canonical" href={canonicalUrl} />
		<meta property="og:type" content="website" />
		<meta property="og:locale" content="en_US" />
		<meta property="og:url" content={canonicalUrl} />
		<meta property="og:site_name" content="NaufalRF NGL" />
		<meta property="og:title" content={title} />
		<meta property="og:description" content={description} />
		<meta name="twitter:card" content="summary" />
		<meta name="twitter:creator" content="@naufalrf" />
		<meta name="twitter:title" content={title} />
		<meta name="twitter:description" content={description} />
	{:else}
		<title>NaufalRF NGL</title>
	{/if}
	<link rel="preconnect" href="https://fonts.googleapis.com" />
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />
	<link
		href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
		rel="stylesheet"
	/>
	{#if gaMeasurementId}
		<script async src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}></script>
		<!-- The inline script is built from JSON.stringify'd trusted config and escaped closing tags. -->
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html `<scr${''}ipt>window.dataLayer = window.dataLayer || []; function gtag(){dataLayer.push(arguments);} gtag('js', new Date()); gtag('config', ${JSON.stringify(gaMeasurementId)}, { send_page_view: false });</scr${''}ipt>`}
	{/if}
</svelte:head>

<div class="ngl-root">
	<div class="fixed right-4 top-4 z-50">
		<ThemeToggler />
	</div>
	<LivePresenceBadge socketUrl={livePresenceSocketUrl} />
	{@render children()}
</div>
