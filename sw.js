// Works offline. Always asks the network first, so an update is never stale.

const CACHE = 'elegans-4';

const FILES = [
	'./',
	'./manifest.webmanifest',
	'./microscope.html',
	'./css/app.css',
	'./css/sketch.css',
	'./icons/icon-64.png',
	'./icons/icon-180.png',
	'./icons/icon-192.png',
	'./icons/sketch-64.png',
	'./icons/sketch-180.png',
	'./icons/sketch-192.png',
	'./js/app.js',
	'./js/camera.js',
	'./js/data/connectome-weights.js',
	'./js/data/neurons.js',
	'./js/render/gl.js',
	'./js/render/renderer.js',
	'./js/render/shaders.js',
	'./js/render/spine.js',
	'./js/sim/body.js',
	'./js/sim/brain.js',
	'./js/sim/world.js',
	'./js/sketch/layout.js',
	'./js/sketch/lettering.js',
	'./js/sketch/main.js',
	'./js/sketch/margins.js',
	'./js/sketch/notes.js',
	'./js/sketch/paper.js',
	'./js/sketch/pencil.js',
	'./js/sketch/pulse.js',
	'./js/sketch/random.js',
	'./js/sketch/stage.js',
	'./js/sketch/theatre.js',
	'./js/ui/gestures.js',
	'./js/ui/glass.js',
	'./js/ui/icons.js',
	'./js/ui/inspector.js',
	'./js/ui/menu.js',
	'./js/ui/neuron-map.js',
	'./js/ui/sheets.js',
	'./js/ui/spring.js',
	'./js/ui/trace.js',
];

self.addEventListener('install', (event) => {
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
	self.skipWaiting();
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);
			try {
				const fresh = await fetch(request);
				if (fresh.ok) cache.put(request, fresh.clone());
				return fresh;
			} catch {
				return (await cache.match(request, { ignoreSearch: true })) ?? Response.error();
			}
		})(),
	);
});
