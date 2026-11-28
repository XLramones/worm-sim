/** The Nervous System panel: the map, live readouts, and one neuron up close. */

import { TYPES } from '../data/neurons.js';
import { icon } from './icons.js';
import { NeuronMap } from './neuron-map.js';
import { Spring, reducedMotion } from './spring.js';
import { Recorder, drawTrace } from './trace.js';

const compact = matchMedia('(max-width: 720px)');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const PLURAL = { sensory: 'Sensory', inter: 'Interneurons', motor: 'Motor' };

export class Inspector {
	constructor({ world, glass, announce, onToggle, onSelect }) {
		this.world = world;
		this.announce = announce;
		this.onToggle = onToggle;
		this.onSelect = onSelect;
		this.element = document.getElementById('inspector');
		this.detail = document.getElementById('detail');
		this.results = document.getElementById('results');
		this.search = document.getElementById('search');
		this.tip = document.getElementById('mapTip');
		this.recorder = new Recorder(world);
		this.byName = new Map(world.neurons.map((n, i) => [n.name, i]));
		this.byId = new Map(world.neurons.map((n, i) => [n.id, i]));
		this.totals = {};
		for (const n of world.neurons) this.totals[n.type] = (this.totals[n.type] ?? 0) + 1;

		this.isOpen = false;
		this.selected = -1;
		this.filter = null;
		this.hoverX = null;
		this.slide = new Spring(0, { response: 0.48, damping: 0.88 });
		this.height = new Spring(0, { response: 0.4, damping: 0.86 });
		this.dragging = null;
		this.sinceReadout = 1;

		this.map = new NeuronMap(document.getElementById('map'), world, {
			onSelect: (i) => this.select(i === this.selected ? -1 : i),
			onHover: (i) => this.showTip(i),
		});

		glass.add(this.element, { radius: 26, frost: 0.78, presence: () => this.slide.value * this.visibility });
		this.visibility = 1;
		this.glassSurface = glass.surfaces[glass.surfaces.length - 1];

		document.getElementById('inspectorClose').addEventListener('click', () => this.toggle(false));
		this.search.addEventListener('input', () => this.runSearch());
		this.search.addEventListener('keydown', (e) => {
			if (e.key === 'Escape') {
				if (this.search.value) this.clearSearch();
				else this.search.blur();
				e.stopPropagation();
			} else if (e.key === 'ArrowDown') {
				this.results.querySelector('button')?.focus();
				e.preventDefault();
			} else if (e.key === 'Enter') {
				this.results.querySelector('button')?.click();
			}
		});
		this.results.addEventListener('keydown', (e) => {
			const all = [...this.results.querySelectorAll('button')];
			const at = all.indexOf(document.activeElement);
			if (e.key === 'ArrowDown') all[at + 1]?.focus();
			else if (e.key === 'ArrowUp') (all[at - 1] ?? this.search).focus();
			else return;
			e.preventDefault();
			e.stopPropagation();
		});
		this.results.addEventListener('click', (e) => {
			const button = e.target.closest('button');
			if (!button) return;
			this.clearSearch();
			this.search.blur();
			this.select(Number(button.dataset.index));
		});

		world.addEventListener('silence', () => this.syncSilence());
		this.attachDrag();
		this.renderOverview();
	}

	// ---- Opening ---------------------------------------------------------------

	toggle(open = !this.isOpen) {
		if (open === this.isOpen) return;
		this.isOpen = open;
		if (open) {
			this.element.hidden = false;
			if (compact.matches) this.height.jump(innerHeight * 0.62);
		} else if (this.element.contains(document.activeElement)) {
			document.activeElement.blur();
		}
		this.slide.set(open ? 1 : 0);
		if (reducedMotion()) this.slide.jump(open ? 1 : 0);
		this.onToggle(open);
	}

	focusSearch() {
		this.toggle(true);
		this.search.focus();
		this.search.select();
	}

	/** On a phone the panel is a sheet you can drag. */
	attachDrag() {
		const handle = this.element.querySelector('header');
		handle.addEventListener('pointerdown', (e) => {
			if (!compact.matches || e.target.closest('button')) return;
			handle.setPointerCapture(e.pointerId);
			this.dragging = { y: e.clientY, height: this.height.value, t: e.timeStamp, v: 0 };
		});
		handle.addEventListener('pointermove', (e) => {
			const d = this.dragging;
			if (!d) return;
			const max = innerHeight * 0.9;
			let h = d.height + (d.y - e.clientY);
			if (h > max) h = max + (h - max) * 0.22;
			d.v = (h - this.height.value) / Math.max(0.008, (e.timeStamp - d.t) / 1000);
			d.t = e.timeStamp;
			this.height.jump(h);
		});
		const end = () => {
			const d = this.dragging;
			if (!d) return;
			this.dragging = null;
			const landing = this.height.value + d.v * 0.18;
			if (landing < innerHeight * 0.4) {
				this.toggle(false);
				return;
			}
			this.height.velocity = d.v;
			this.height.set(landing > innerHeight * 0.76 ? innerHeight * 0.9 : innerHeight * 0.62);
		};
		handle.addEventListener('pointerup', end);
		handle.addEventListener('pointercancel', end);
	}

	// ---- Choosing a neuron -------------------------------------------------------

	select(index) {
		if (index === this.selected) return;
		this.selected = index;
		this.map.select(index);
		this.world.release();
		if (index < 0) this.renderOverview();
		else this.renderNeuron(index);
		this.detail.scrollTop = 0;
		this.onSelect(index);
	}

	showTip(index) {
		const { tip, map } = this;
		if (index < 0) {
			tip.style.opacity = 0;
			return;
		}
		const p = map.points[index];
		tip.textContent = this.world.neurons[index].name;
		const half = tip.offsetWidth / 2;
		const x = clamp(p.x - half, 6, map.width - half * 2 - 6);
		const y = p.y > 46 ? p.y - 36 : p.y + 14;
		tip.style.transform = `translate(${x}px, ${y}px)`;
		tip.style.opacity = 1;
	}

	clearSearch() {
		this.search.value = '';
		this.runSearch();
	}

	runSearch() {
		const q = this.search.value.trim().toLowerCase();
		const searching = q.length > 0;
		this.element.classList.toggle('searching', searching);
		this.results.hidden = !searching;
		if (!searching) return;

		const score = (n) => {
			const name = n.name.toLowerCase();
			if (name === q || n.cls.toLowerCase() === q) return 0;
			if (name.startsWith(q)) return 1;
			if (n.blurb.toLowerCase().split(/\W+/).some((word) => word.startsWith(q))) return 2;
			if (TYPES[n.type].toLowerCase().startsWith(q)) return 3;
			return -1;
		};
		const found = this.world.neurons
			.map((n, index) => ({ n, index, score: score(n) }))
			.filter((r) => r.score >= 0)
			.sort((a, b) => a.score - b.score || a.n.name.localeCompare(b.n.name, 'en', { numeric: true }));

		this.results.innerHTML = found.length
			? found
					.slice(0, 80)
					.map(
						({ n, index }) =>
							`<li><button type="button" data-index="${index}"><span class="dot ${n.type}"></span><b>${n.name}</b><small>${n.blurb}</small></button></li>`,
					)
					.join('')
			: '<li class="none"><b>No Results</b>Try a name like AVAL, or a sense like touch.</li>';
		this.results.scrollTop = 0;
	}

	// ---- The whole system -----------------------------------------------------------

	renderOverview() {
		this.detail.innerHTML = `
			<div class="group" role="group" aria-label="Show on map">
				${Object.keys(TYPES)
					.map(
						(type) => `
					<button class="row" type="button" data-type="${type}" aria-pressed="true">
						<span class="dot ${type}"></span>
						<span class="name">${PLURAL[type]}</span>
						<span class="value" data-active="${type}"></span>
					</button>`,
					)
					.join('')}
			</div>
			<div class="group balance">
				<div class="ends"><span data-end="back">Backward</span><span data-end="ahead">Forward</span></div>
				<div class="track" role="img" aria-label="Balance of the command neurons"><i></i></div>
				<p class="caption">Five pairs of command neurons decide which way to crawl. A strong pull to one side changes the worm’s mind.</p>
			</div>`;
		for (const row of this.detail.querySelectorAll('[data-type]')) {
			row.addEventListener('click', () => this.toggleFilter(row.dataset.type));
		}
		this.applyFilter();
		this.sinceReadout = 1;
	}

	toggleFilter(type) {
		const all = Object.keys(TYPES);
		const now = new Set(this.filter ?? all);
		// The first tap isolates a kind. Later taps add and remove.
		if (!this.filter) this.filter = new Set([type]);
		else {
			if (now.has(type)) now.delete(type);
			else now.add(type);
			this.filter = now.size === 0 || now.size === all.length ? null : now;
		}
		this.applyFilter();
	}

	applyFilter() {
		this.map.filter = this.filter;
		for (const row of this.detail.querySelectorAll('[data-type]')) {
			row.setAttribute('aria-pressed', String(!this.filter || this.filter.has(row.dataset.type)));
		}
	}

	updateOverview() {
		const { world } = this;
		const active = { sensory: 0, inter: 0, motor: 0 };
		world.neurons.forEach((n, i) => {
			if (world.recent[i] > 0.3 && !world.silenced.has(n.id)) active[n.type]++;
		});
		for (const type in active) {
			const el = this.detail.querySelector(`[data-active="${type}"]`);
			if (el) el.textContent = `${active[type]} of ${this.totals[type]} active`;
		}
	}

	updateBalance() {
		const fill = this.detail.querySelector('.track i');
		if (!fill) return;
		// Positive lean is backward, which is drawn to the left.
		const v = clamp(this.world.lean / 0.26, -1, 1);
		fill.style.left = `${v > 0 ? 50 - v * 50 : 50}%`;
		fill.style.right = `${v > 0 ? 50 : 50 + v * 50}%`;
		this.detail.querySelector('[data-end="back"]').classList.toggle('on', this.world.state === 'reverse');
		this.detail.querySelector('[data-end="ahead"]').classList.toggle('on', this.world.state !== 'reverse');
	}

	// ---- One neuron ----------------------------------------------------------------

	renderNeuron(index) {
		const n = this.world.neurons[index];
		const { out, in: into } = this.map.links;
		const silenced = this.world.silenced.has(n.id);
		const where = n.side < 0 ? ', left' : n.side > 0 ? ', right' : '';

		const chips = (title, links) => {
			if (!links.length) return '';
			const shown = links.slice(0, 9);
			return `<section class="links"><h4>${title}</h4><div>
				${shown
					.map((l) => {
						const m = this.world.neurons[l.index];
						return `<button class="chip" type="button" data-go="${l.index}"><span class="dot ${m.type}"></span>${m.name}<em>${l.weight}</em></button>`;
					})
					.join('')}
				${links.length > shown.length ? `<span class="more">and ${links.length - shown.length} more</span>` : ''}
			</div></section>`;
		};

		this.detail.innerHTML = `
			<div class="neuron ${n.type}">
				<div class="head">
					<div>
						<h3>${n.name}</h3>
						<p class="kind"><span class="dot"></span>${TYPES[n.type]}${where}</p>
					</div>
					<button class="round" type="button" data-back data-icon="close" aria-label="Back to overview">${icon('close')}</button>
				</div>
				<p class="blurb">${n.blurb}</p>
				<div class="trace"><canvas role="img" aria-label="Firing rate over the last six seconds"></canvas><span></span></div>
				<div class="buttons">
					<button class="push" type="button" data-hold ${silenced ? 'disabled' : ''}>${icon('bolt')}Stimulate</button>
					<button class="push" type="button" data-silence aria-pressed="${silenced}">${icon('silence')}<span>${silenced ? 'Silenced' : 'Silence'}</span></button>
				</div>
				${chips('Sends to', out)}
				${chips('Hears from', into)}
			</div>`;

		const d = this.detail;
		d.querySelector('[data-back]').addEventListener('click', () => this.select(-1));
		for (const chip of d.querySelectorAll('[data-go]')) {
			chip.addEventListener('click', () => this.select(Number(chip.dataset.go)));
		}

		const hold = d.querySelector('[data-hold]');
		const press = () => {
			hold.classList.add('held');
			this.world.hold(n.id);
		};
		const lift = () => {
			hold.classList.remove('held');
			this.world.release();
		};
		hold.addEventListener('pointerdown', (e) => {
			hold.setPointerCapture(e.pointerId);
			press();
		});
		for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(type, lift);
		hold.addEventListener('keydown', (e) => {
			if (e.key !== ' ' && e.key !== 'Enter') return;
			e.preventDefault();
			e.stopPropagation();
			if (!e.repeat) press();
		});
		hold.addEventListener('keyup', (e) => {
			if (e.key === ' ' || e.key === 'Enter') lift();
		});

		const silence = d.querySelector('[data-silence]');
		silence.addEventListener('click', () => {
			const on = !this.world.silenced.has(n.id);
			this.world.setSilenced(n.id, on);
			this.announce(on ? `${n.name} silenced` : `${n.name} restored`);
		});

		const trace = d.querySelector('.trace');
		trace.addEventListener('pointermove', (e) => {
			this.hoverX = e.clientX - trace.getBoundingClientRect().left;
		});
		trace.addEventListener('pointerleave', () => {
			this.hoverX = null;
		});
		this.hoverX = null;
		this.sinceReadout = 1;
	}

	/** Keep the buttons true when neurons are silenced or restored elsewhere. */
	syncSilence() {
		if (this.selected < 0) return;
		const on = this.world.silenced.has(this.world.neurons[this.selected].id);
		const button = this.detail.querySelector('[data-silence]');
		button.setAttribute('aria-pressed', String(on));
		button.querySelector('span').textContent = on ? 'Silenced' : 'Silence';
		this.detail.querySelector('[data-hold]').disabled = on;
	}

	updateNeuron(fresh) {
		const canvas = this.detail.querySelector('.trace canvas');
		if (!canvas || !this.map.colors) return;
		const n = this.world.neurons[this.selected];
		const at = drawTrace(canvas, this.recorder, this.selected, {
			color: this.map.colors[n.type],
			ink: this.map.label,
			grid: this.map.edge,
			hoverX: this.hoverX,
		});
		const label = this.detail.querySelector('.trace span');
		const say = (rate) => {
			const r = Math.round(rate);
			return r === 0 ? 'Quiet' : `${r} ${r === 1 ? 'time' : 'times'} a second`;
		};
		if (at) {
			label.textContent = `${say(at.rate)}, ${at.seconds < 0.05 ? 'now' : `${at.seconds.toFixed(1)} s ago`}`;
			this.hovering = true;
		} else if (fresh || this.hovering) {
			this.hovering = false;
			const rate = this.recorder.rate(this.selected);
			label.textContent = this.world.silenced.has(n.id) ? 'Silenced' : Math.round(rate) === 0 ? 'Quiet' : `Firing ${say(rate)}`;
		}
	}

	// ---- Every frame ----------------------------------------------------------------

	/** How much room the panel takes from the stage. */
	get inset() {
		const p = clamp(this.slide.value, 0, 1);
		if (compact.matches) return { right: 0, bottom: p * (this.height.value + 8) };
		return { right: p * (344 + 12), bottom: 0 };
	}

	step(dt, time) {
		const { element } = this;
		const p = this.slide.step(dt);
		if (!this.isOpen && p < 0.005) {
			element.hidden = true;
			return;
		}
		element.style.opacity = this.visibility.toFixed(3);
		if (compact.matches) {
			// The window may have been narrowed while the panel was open.
			if (this.isOpen && !this.dragging && this.height.target < 120) this.height.jump(innerHeight * 0.62);
			element.style.height = `${this.height.step(dt).toFixed(1)}px`;
			element.style.transform = `translateY(${((1 - p) * (this.height.value + 30)).toFixed(2)}px)`;
			this.glassSurface.radius = 34;
		} else {
			element.style.height = '';
			element.style.transform = `translateX(${((1 - p) * 380).toFixed(2)}px)`;
			this.glassSurface.radius = 26;
		}

		this.sinceReadout += dt;
		const fresh = this.sinceReadout > 0.25;
		if (fresh) this.sinceReadout = 0;
		this.map.draw(dt, time);
		if (this.selected >= 0) this.updateNeuron(fresh);
		else {
			if (fresh) this.updateOverview();
			this.updateBalance();
		}
	}
}
