/** Elegans: brings the world, the microscope and the interface together. */

import { World, TICK } from './sim/world.js';
import { MICRONS_PER_UNIT } from './sim/body.js';
import { Renderer } from './render/renderer.js';
import { Camera, LENSES, MIN_ZOOM } from './camera.js';
import { Glass } from './ui/glass.js';
import { Spring, reducedMotion } from './ui/spring.js';
import { placeIcons } from './ui/icons.js';
import { Menu } from './ui/menu.js';
import { Sheets, Tap } from './ui/sheets.js';
import { Inspector } from './ui/inspector.js';
import { attachGestures } from './ui/gestures.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const LIGHTS = ['brightfield', 'darkfield', 'fluorescence'];
const SPEEDS = [0.25, 0.5, 1, 2, 5, 10];
const STATUS = {
	exploring: 'Exploring',
	tracking: 'Following a scent',
	feeding: 'Feeding',
	backing: 'Backing up',
	turning: 'Turning around',
	fleeing: 'Hurrying forward',
	resting: 'Not moving',
};

// ---- Preferences ---------------------------------------------------------------

const prefs = {
	light: null,
	speed: 1,
	welcomed: false,
	fed: false,
	...(() => {
		try {
			return JSON.parse(localStorage.getItem('elegans') || '{}');
		} catch {
			return {};
		}
	})(),
};
function save() {
	try {
		localStorage.setItem('elegans', JSON.stringify(prefs));
	} catch {
		// Private browsing. Nothing is remembered, and that's fine.
	}
}

// ---- The pieces ------------------------------------------------------------------

const canvas = $('stage');
const world = new World();
const camera = new Camera();
const glass = new Glass();
let renderer;

try {
	renderer = new Renderer(canvas, world);
} catch (error) {
	document.body.innerHTML = '<p class="notice"><b>Elegans can’t run here.</b>It needs WebGL 2, which this browser or device doesn’t offer.</p>';
	throw error;
}

placeIcons();

const darkScheme = matchMedia('(prefers-color-scheme: dark)');
const state = {
	light: LIGHTS.includes(prefs.light) ? prefs.light : darkScheme.matches ? 'darkfield' : 'brightfield',
	speed: SPEEDS.includes(prefs.speed) ? prefs.speed : 1,
	paused: false,
};

const announce = (text) => {
	const live = $('announce');
	live.textContent = '';
	requestAnimationFrame(() => {
		live.textContent = text;
	});
};

// Order here is the order glass is layered.
const chrome = new Spring(0, { response: 0.7, damping: 0.95 });
const launch = { fade: new Spring(1, { response: 1.1, damping: 1 }) };
let compactHidden = 0;
const barPresence = () => chrome.value * (1 - sheetAmount) * (1 - compactHidden);
let sheetAmount = 0;

glass.add($('actions'), { radius: 26, frost: 0, presence: () => chrome.value * (1 - sheetAmount) });
glass.add($('lenses'), { radius: 26, frost: 0, presence: barPresence });
glass.add($('controls'), { radius: 26, frost: 0, presence: barPresence });

const inspector = new Inspector({
	world,
	glass,
	announce,
	onToggle(open) {
		$('inspectorButton').setAttribute('aria-pressed', String(open));
		arrange();
	},
	onSelect() {},
});
const menu = new Menu($('menu'), glass);
const sheets = new Sheets($('sheet'), glass);

// ---- Illumination ------------------------------------------------------------------

const lightSprings = LIGHTS.map((name) => new Spring(name === state.light ? 1 : 0, { response: 0.75, damping: 1 }));
const lightButtons = [...document.querySelectorAll('[data-light]')];
const thumb = document.querySelector('.segmented .thumb');
const thumbX = new Spring(0, { response: 0.4, damping: 0.82 });
const thumbW = new Spring(0, { response: 0.4, damping: 0.9 });

function setLight(name, { remember = true } = {}) {
	state.light = name;
	if (remember) {
		prefs.light = name;
		save();
	}
	lightSprings.forEach((s, i) => s.set(LIGHTS[i] === name ? 1 : 0));
	for (const b of lightButtons) {
		const on = b.dataset.light === name;
		b.setAttribute('aria-checked', String(on));
		b.tabIndex = on ? 0 : -1;
	}
	const tone = name === 'brightfield' ? 'light' : 'dark';
	if (root.dataset.tone !== tone) root.dataset.tone = tone;
	document.querySelector('meta[name="theme-color"]').content = tone === 'light' ? '#eef0f0' : '#0b0d10';
	inspector.map.restyle();
	placeThumb();
}

function placeThumb(jump = false) {
	const on = lightButtons.find((b) => b.dataset.light === state.light);
	if (!on.offsetWidth) return;
	thumbX.set(on.offsetLeft);
	thumbW.set(on.offsetWidth);
	if (jump || thumbW.value === 0 || reducedMotion()) {
		thumbX.jump(on.offsetLeft);
		thumbW.jump(on.offsetWidth);
	}
}

for (const b of lightButtons) {
	b.setAttribute('aria-label', b.title);
	b.addEventListener('click', () => setLight(b.dataset.light));
}
radioKeys($('light'), lightButtons);
darkScheme.addEventListener('change', () => {
	if (!prefs.light) setLight(darkScheme.matches ? 'darkfield' : 'brightfield', { remember: false });
});

/** Arrow keys move through a radio group, as they should. */
function radioKeys(group, buttons) {
	group.addEventListener('keydown', (e) => {
		const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
		if (!step) return;
		e.preventDefault();
		e.stopPropagation();
		const at = buttons.indexOf(document.activeElement);
		const next = buttons[(at + step + buttons.length) % buttons.length];
		next.focus();
		next.click();
	});
}

// ---- Magnification -----------------------------------------------------------------

const lensButtons = LENSES.map((zoom) => {
	const b = document.createElement('button');
	b.type = 'button';
	b.setAttribute('role', 'radio');
	b.setAttribute('aria-label', `${zoom} times`);
	b.addEventListener('click', () => camera.zoomTo(zoom));
	$('lenses').append(b);
	return b;
});
radioKeys($('lenses'), lensButtons);

let lensText = '';
function updateLenses() {
	const zoom = clamp(camera.zoomTarget ?? camera.zoom, MIN_ZOOM, 100);
	const shown = clamp(camera.zoom, MIN_ZOOM, 100);
	let nearest = 0;
	LENSES.forEach((l, i) => {
		if (Math.abs(Math.log(l / zoom)) < Math.abs(Math.log(LENSES[nearest] / zoom))) nearest = i;
	});
	const value = shown < 9.95 ? shown.toFixed(1).replace(/\.0$/, '') : String(Math.round(shown));
	const text = `${nearest}:${value}`;
	if (text === lensText) return;
	lensText = text;
	lensButtons.forEach((b, i) => {
		const on = i === nearest;
		b.textContent = on ? `${value}×` : String(LENSES[i]);
		b.setAttribute('aria-checked', String(on));
		b.tabIndex = on ? 0 : -1;
	});
}

const scale = { bar: $('scalebar').querySelector('span'), label: $('scalebar').querySelector('b'), width: new Spring(80, { response: 0.4, damping: 1 }), text: '' };
function updateScale(dt) {
	const pxPerMicron = camera.scale / MICRONS_PER_UNIT;
	const ideal = 110 / pxPerMicron;
	const power = 10 ** Math.floor(Math.log10(ideal));
	const step = [5, 2, 1].find((m) => m * power <= ideal) * power;
	scale.width.set(step * pxPerMicron);
	// Glide between round numbers, but track zoom exactly otherwise.
	const text = step >= 1000 ? `${step / 1000} mm` : `${step} µm`;
	if (text === scale.text) scale.width.jump(step * pxPerMicron);
	else {
		scale.text = text;
		scale.label.textContent = text;
	}
	scale.bar.style.width = `${scale.width.step(dt).toFixed(1)}px`;
}

// ---- Time ----------------------------------------------------------------------------

const speedLabel = (s) => `${s}×`;

function setSpeed(speed) {
	state.speed = speed;
	prefs.speed = speed;
	save();
	$('speedButton').textContent = speedLabel(speed);
	$('speedButton').setAttribute('aria-label', `Speed, ${speed} times`);
}

function setPaused(paused) {
	state.paused = paused;
	$('playButton').classList.toggle('alt', paused);
	$('playButton').setAttribute('aria-label', paused ? 'Play' : 'Pause');
	$('playButton').title = paused ? 'Play (Space)' : 'Pause (Space)';
}

$('playButton').addEventListener('click', () => setPaused(!state.paused));
$('speedButton').addEventListener('click', () =>
	menu.toggle(
		$('speedButton'),
		[...SPEEDS].reverse().map((s) => ({ label: speedLabel(s), checked: s === state.speed, action: () => setSpeed(s) })),
		{ above: true, align: 'center', compact: true },
	),
);

// ---- Following -------------------------------------------------------------------------

$('followButton').addEventListener('click', () => camera.follow());

// ---- The More menu -----------------------------------------------------------------------

$('moreButton').addEventListener('click', () =>
	menu.toggle($('moreButton'), [
		{ icon: 'trash', label: 'Clear Food', key: '⌫', disabled: world.food.length === 0, action: clearFood },
		{ icon: 'heal', label: 'Restore All Neurons', disabled: world.silenced.size === 0, action: restoreAll },
		{ icon: 'again', label: 'New Worm', action: newWorm },
		{ separator: true },
		{ icon: 'camera', label: 'Save Image', key: 'S', action: saveImage },
		...(matchMedia('(any-pointer: fine)').matches ? [{ icon: 'keyboard', label: 'Keyboard Shortcuts', key: '?', action: () => sheets.open('keys') }] : []),
		{ separator: true },
		{ icon: 'info', label: 'How It Works', action: () => sheets.open('about') },
		{ icon: 'pencil', label: 'Pencil Theatre', action: () => (location.href = './') },
		{ icon: 'out', label: 'View Source', href: 'https://github.com/XLramones/worm-sim/tree/elegans' },
	]),
);
$('inspectorButton').addEventListener('click', () => inspector.toggle());

function clearFood() {
	if (!world.food.length) return;
	world.clearFood();
	announce('Food cleared');
}

function restoreAll() {
	world.healAll();
	announce('All neurons restored');
}

function newWorm() {
	if (reducedMotion()) return resetWorm();
	launch.fade.response = 0.34;
	launch.fade.set(1);
	setTimeout(() => {
		resetWorm();
		launch.fade.response = 0.6;
		launch.fade.set(0);
	}, 300);
}

function resetWorm() {
	world.reset();
	renderer.clearTracks();
	inspector.syncSilence();
	camera.follow();
	camera.jump(world.body);
	setPaused(false);
	announce('A new worm');
}

async function saveImage() {
	draw({ glass: false });
	const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
	if (!blob) return;
	if (!reducedMotion()) $('flash').animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
	const file = new File([blob], 'Elegans.png', { type: 'image/png' });
	if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] });
		} catch {
			// The share sheet was dismissed.
		}
		return;
	}
	const link = document.createElement('a');
	link.href = URL.createObjectURL(blob);
	link.download = 'Elegans.png';
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 4000);
	announce('Image saved');
}

// ---- Touching the world ---------------------------------------------------------------

const overWorm = (px, py) => {
	const w = camera.toWorld(px, py);
	const hit = world.body.nearest(w.x, w.y);
	const pad = matchMedia('(pointer: coarse)').matches ? 16 : 7;
	return hit.edge * camera.scale < pad ? hit : null;
};

function feedAt(x, y) {
	const food = world.addFood(x, y);
	if (!food) return;
	navigator.vibrate?.(8);
	if (!prefs.fed) {
		prefs.fed = true;
		save();
		$('hint').classList.add('gone');
	}
	announce('Food placed');
}

const PLACES = { nose: 'Touched the nose', front: 'Touched the front', rear: 'Touched the rear' };
function touchAt(s, x, y) {
	const where = world.touch(s);
	renderer.ripple(x, y, 30 + 26 / Math.sqrt(camera.scale));
	navigator.vibrate?.(14);
	announce(PLACES[where]);
}

attachGestures(canvas, camera, {
	isOver: (px, py) => overWorm(px, py) !== null,
	onStart: () => document.activeElement?.blur?.(),
	onTap(px, py) {
		const w = camera.toWorld(px, py);
		const hit = overWorm(px, py);
		if (hit) touchAt(hit.s, w.x, w.y);
		else feedAt(w.x, w.y);
	},
});

// ---- Keyboard ------------------------------------------------------------------------

document.addEventListener('keydown', (e) => {
	if (e.metaKey || e.ctrlKey || e.altKey || sheets.isOpen) return;
	if (e.target.matches?.('input')) return;
	const onControl = e.target.matches?.('button, a');
	const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
	const pan = 70;

	const actions = {
		' ': () => !onControl && setPaused(!state.paused),
		'[': () => setSpeed(SPEEDS[Math.max(0, SPEEDS.indexOf(state.speed) - 1)]),
		']': () => setSpeed(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(state.speed) + 1)]),
		f: () => {
			const a = world.heading + (Math.random() - 0.5) * 1.6;
			feedAt(world.body.x[0] + Math.cos(a) * 120, world.body.y[0] + Math.sin(a) * 120);
		},
		t: () => touchAt(0.03, world.body.x[0], world.body.y[0]),
		l: () => setLight(LIGHTS[(LIGHTS.indexOf(state.light) + 1) % LIGHTS.length]),
		1: () => camera.zoomTo(LENSES[0]),
		2: () => camera.zoomTo(LENSES[1]),
		3: () => camera.zoomTo(LENSES[2]),
		'+': () => camera.zoomTo((camera.zoomTarget ?? camera.zoom) * 1.4),
		'=': () => camera.zoomTo((camera.zoomTarget ?? camera.zoom) * 1.4),
		'-': () => camera.zoomTo((camera.zoomTarget ?? camera.zoom) / 1.4),
		ArrowLeft: () => camera.panBy(pan, 0),
		ArrowRight: () => camera.panBy(-pan, 0),
		ArrowUp: () => camera.panBy(0, pan),
		ArrowDown: () => camera.panBy(0, -pan),
		c: () => camera.follow(),
		n: () => inspector.toggle(),
		'/': () => inspector.focusSearch(),
		s: saveImage,
		Backspace: clearFood,
		Delete: clearFood,
		'?': () => sheets.open('keys'),
		Escape: () => (inspector.selected >= 0 ? inspector.select(-1) : inspector.toggle(false)),
	};
	const act = actions[key] ?? actions[e.key];
	if (!act) return;
	const handled = act();
	if (!(key === ' ' && onControl) && handled !== false) e.preventDefault();
});

// ---- What the worm is doing ----------------------------------------------------------

const status = { element: $('status'), shown: '', next: '', since: 0, swapping: false };
function updateStatus(dt) {
	const now = state.paused ? 'Paused' : STATUS[world.behavior];
	if (now !== status.next) {
		status.next = now;
		status.since = 0;
	}
	status.since += dt;
	// Let a moment pass before saying so, or the words flicker.
	const settle = now === 'Paused' || status.shown === 'Paused' || status.shown === '' ? 0 : 0.3;
	if (status.next === status.shown || status.swapping || status.since < settle) return;
	status.swapping = true;
	status.element.classList.add('changing');
	setTimeout(() => {
		status.shown = status.next;
		status.element.textContent = status.shown;
		canvas.setAttribute('aria-label', `Microscope view of a worm in a dish. ${status.shown}.`);
		status.element.classList.remove('changing');
		status.swapping = false;
	}, status.shown ? 190 : 0);
}

const tag = { element: $('tag'), label: $('tag').querySelector('b'), name: '' };
function updateTag() {
	const i = inspector.selected;
	const on = i >= 0 && inspector.isOpen;
	tag.element.classList.toggle('on', on);
	if (!on) return;
	const p = renderer.locate(i, camera);
	const { name } = world.neurons[i];
	if (name !== tag.name) {
		tag.name = name;
		tag.label.textContent = name;
	}
	tag.element.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
}

// ---- Resolution ------------------------------------------------------------------------

const solid = matchMedia('(prefers-reduced-transparency: reduce)');
const contrast = matchMedia('(prefers-contrast: more)');
const quality = { limit: 2, slow: 0, frames: 0 };

/** Step the resolution down if this machine can't keep up. */
function watchQuality(dt) {
	// Longer gaps mean the page was in the background, not that it was slow.
	if (dt > 0.1 || document.hidden) return;
	quality.frames++;
	if (dt > 0.0235) quality.slow++;
	if (quality.frames < 90) return;
	if (quality.slow > 55 && quality.limit > 1) quality.limit = Math.max(1, quality.limit - 0.25);
	quality.frames = 0;
	quality.slow = 0;
}

document.addEventListener('visibilitychange', () => {
	quality.frames = 0;
	quality.slow = 0;
});

let resized = true;

/** Choose a dock layout for the room left beside the inspector. */
function arrange() {
	const room = innerWidth - (inspector.isOpen && innerWidth > 720 ? 356 : 0);
	$('dock').dataset.room = room >= 900 ? 'wide' : room >= 700 ? 'icons' : 'narrow';
	placeThumb(true);
}

addEventListener('resize', () => {
	resized = true;
	quality.frames = 0;
	quality.slow = 0;
});

// ---- The loop --------------------------------------------------------------------------

let debt = 0;
let last = performance.now();
let moment = 0;
let frameInfo = { alpha: 1, dt: 0, time: 0, simulated: 0 };

function draw(extra = {}) {
	renderer.draw(camera, { ...frameInfo, ...extra });
}

function frame(now) {
	requestAnimationFrame(frame);
	const dt = clamp((now - last) / 1000, 0, 0.1);
	last = now;
	moment += dt;
	watchQuality((now - (frame.before ?? now)) / 1000);
	frame.before = now;

	// Simulate
	let simulated = 0;
	if (!state.paused) {
		debt += dt * state.speed;
		let budget = 24;
		while (debt >= TICK && budget-- > 0) {
			world.step();
			inspector.recorder.push();
			debt -= TICK;
			simulated += TICK;
		}
		if (debt > TICK) debt = 0;
	}

	// Interface
	const c = chrome.step(dt);
	sheetAmount = sheets.step(dt);
	menu.step(dt);
	inspector.visibility = 1 - sheetAmount;
	inspector.step(dt, moment);
	const inset = inspector.inset;
	compactHidden = inset.bottom > 0 ? clamp(inspector.slide.value, 0, 1) : 0;
	root.style.setProperty('--inset-r', `${inset.right.toFixed(2)}px`);
	root.style.setProperty('--chrome', (clamp(c, 0, 1) * (1 - sheetAmount)).toFixed(3));
	const dock = $('dock');
	dock.style.opacity = compactHidden > 0 ? (clamp(c, 0, 1) * (1 - sheetAmount) * (1 - compactHidden)).toFixed(3) : '';
	dock.style.visibility = compactHidden > 0.98 ? 'hidden' : '';
	$('scalebar').style.visibility = compactHidden > 0.4 ? 'hidden' : '';

	if (resized) {
		resized = false;
		camera.width = innerWidth;
		camera.height = innerHeight;
		arrange();
	}
	thumb.style.transform = `translateX(${thumbX.step(dt).toFixed(2)}px)`;
	thumb.style.width = `${thumbW.step(dt).toFixed(2)}px`;
	camera.inset.right = inset.right;
	camera.inset.bottom = inset.bottom;
	camera.update(dt, world.body, state.paused ? 1 : state.speed);
	const following = String(camera.following);
	if ($('followButton').getAttribute('aria-pressed') !== following) $('followButton').setAttribute('aria-pressed', following);
	updateLenses();
	updateScale(dt);
	updateStatus(dt);

	// Draw
	const dpr = Math.min(quality.limit, devicePixelRatio || 1);
	renderer.resize(innerWidth, innerHeight, dpr);
	lightSprings.forEach((s, i) => {
		renderer.light[i] = clamp(s.step(dt), 0, 1);
	});
	renderer.fade = clamp(launch.fade.step(dt), 0, 1);
	renderer.dim = sheetAmount;
	renderer.solid = solid.matches || contrast.matches ? 1 : 0;
	renderer.glass = glass.collect();
	frameInfo = { alpha: state.paused ? 1 : clamp(debt / TICK, 0, 1), dt, time: moment, simulated };
	draw();
	updateTag();
}

canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => {
	renderer.programs = {};
	renderer.build();
});

// ---- Begin ---------------------------------------------------------------------------

setLight(state.light, { remember: false });
setSpeed(state.speed);
setPaused(false);

camera.width = innerWidth;
camera.height = innerHeight;
camera.zoom = reducedMotion() ? 10 : 5.4;
camera.jump(world.body);

function reveal() {
	chrome.set(1);
	if (reducedMotion()) chrome.jump(1);
	camera.zoomTo(10);
	if (!prefs.fed) {
		$('hint').textContent = `${Tap()} anywhere to feed`;
		$('hint').hidden = false;
	}
}

launch.fade.set(0);
if (reducedMotion()) launch.fade.jump(0);
requestAnimationFrame(frame);

setTimeout(
	() => {
		if (prefs.welcomed) return reveal();
		sheets.open('welcome', () => {
			prefs.welcomed = true;
			save();
			reveal();
		});
	},
	reducedMotion() ? 0 : prefs.welcomed ? 250 : 900,
);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
	navigator.serviceWorker.register('./sw.js').catch(() => {});
}
