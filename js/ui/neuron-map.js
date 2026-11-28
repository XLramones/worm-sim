/**
 * The nervous system laid flat: every neuron, seen from above.
 * Left cells sit on the left, right on the right, and the ventral cord runs
 * down the middle. The head is given extra room because that is where most of
 * the neurons are.
 */

const CORD = ['VD', 'VA', 'DA', 'VB', 'DB', 'AS', 'DD', 'VC'];
const MARGIN = 18;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Stretch the crowded ends of the body. */
function warp(s) {
	if (s < 0.23) return 0.035 + ((s - 0.055) / 0.175) * 0.5;
	if (s < 0.895) return 0.535 + ((s - 0.23) / 0.665) * 0.3;
	return 0.845 + ((s - 0.895) / 0.07) * 0.13;
}

/** Half-width of the outline, as a fraction of the map's width. */
function outline(t) {
	const ease = (a, b) => {
		const u = clamp((t - a) / (b - a), 0, 1);
		return u * u * (3 - 2 * u);
	};
	const nose = Math.pow(1 - (1 - Math.min(1, t / 0.2)) ** 2.4, 0.55);
	const waist = 1 - 0.24 * ease(0.12, 0.98);
	const tail = t > 0.84 ? Math.pow(Math.max(0, 1 - ((t - 0.84) / 0.16) ** 2.6), 0.55) : 1;
	return 0.5 * nose * waist * tail;
}

/** Cells that live inside the pharynx, along the midline of the head. */
const PHARYNX = /^(I[1-6]|M[1-5]|MC|MI|NSM)$/;

export class NeuronMap {
	constructor(canvas, world, { onSelect, onHover }) {
		this.canvas = canvas;
		this.ctx = canvas.getContext('2d');
		this.world = world;
		this.hover = -1;
		this.selected = -1;
		this.filter = null;
		this.width = 0;
		this.height = 0;
		this.emphasis = new Float32Array(world.neurons.length).fill(1);
		this.links = { out: [], in: [] };
		this.linkFade = 0;

		new ResizeObserver(() => this.layout()).observe(canvas);

		const pick = (e, reach) => {
			const b = canvas.getBoundingClientRect();
			const x = e.clientX - b.left;
			const y = e.clientY - b.top;
			let best = -1;
			let bestD = reach;
			this.points?.forEach((p, i) => {
				const d = Math.hypot(p.x - x, p.y - y);
				if (d < bestD) {
					bestD = d;
					best = i;
				}
			});
			return best;
		};
		canvas.addEventListener('pointermove', (e) => {
			if (e.pointerType !== 'mouse' && !e.buttons) return;
			this.hover = pick(e, 16);
			onHover(this.hover);
		});
		canvas.addEventListener('pointerdown', (e) => {
			if (e.pointerType !== 'mouse') {
				canvas.setPointerCapture(e.pointerId);
				this.hover = pick(e, 22);
				onHover(this.hover);
			}
		});
		canvas.addEventListener('pointerleave', () => {
			this.hover = -1;
			onHover(-1);
		});
		canvas.addEventListener('pointerup', (e) => {
			onSelect(pick(e, e.pointerType === 'mouse' ? 16 : 24));
			if (e.pointerType !== 'mouse') {
				this.hover = -1;
				onHover(-1);
			}
		});
	}

	select(index) {
		this.selected = index;
		this.linkFade = 0;
		this.links = { out: [], in: [] };
		if (index < 0) return;
		const { brain, neurons } = this.world;
		const byId = new Map(neurons.map((n, i) => [n.id, i]));
		const me = neurons[index].id;
		for (let k = brain.rowPtr[me]; k < brain.rowPtr[me + 1]; k++) {
			const to = byId.get(brain.cols[k]);
			if (to !== undefined && to !== index) this.links.out.push({ index: to, weight: Math.abs(brain.vals[k]) });
		}
		neurons.forEach((n, i) => {
			if (i === index) return;
			for (let k = brain.rowPtr[n.id]; k < brain.rowPtr[n.id + 1]; k++) {
				if (brain.cols[k] === me) this.links.in.push({ index: i, weight: Math.abs(brain.vals[k]) });
			}
		});
		for (const set of [this.links.out, this.links.in]) set.sort((a, b) => b.weight - a.weight);
	}

	layout() {
		const { canvas, world } = this;
		const w = canvas.clientWidth;
		const h = canvas.clientHeight;
		if (!w || !h || (w === this.width && h === this.height)) return;
		this.width = w;
		this.height = h;
		const dpr = Math.min(2, devicePixelRatio || 1);
		canvas.width = Math.round(w * dpr);
		canvas.height = Math.round(h * dpr);
		this.dpr = dpr;

		// Head up when there is height to spare, otherwise lying on its side.
		const lying = w > h * 1.15;
		const bodyH = (lying ? w : h) - 20;
		const bodyW = Math.min((lying ? h : w - MARGIN * 2) - 14, Math.max(130, bodyH * (lying ? 0.42 : 0.5)));
		const mid = (lying ? h : w) / 2;
		const place = (along, across) => (lying ? { x: 10 + along, y: mid + across } : { x: mid + across, y: 10 + along });
		this.frame = { bodyH, bodyW, place };
		// Dots shrink to suit the room there is.
		const spacing = Math.sqrt((bodyW * bodyH * 0.52) / 190);
		this.radius = clamp(spacing * 0.27, 1.7, 3.6);

		const homes = world.neurons.map((n) => {
			const t = warp(n.s);
			const wide = outline(t) * bodyW;
			let x = 0;
			if (PHARYNX.test(n.cls)) x = n.side * wide * 0.15;
			else if (n.side !== 0) x = n.side * wide * clamp(0.62 - Math.abs(n.dv) * 0.5, 0.16, 0.8);
			else if (CORD.includes(n.cls)) x = ((CORD.indexOf(n.cls) - 3.5) / 3.5) * wide * 0.62;
			return { x, y: t * bodyH, side: n.side, wide, n };
		});
		const points = homes.map((p) => ({ ...p }));

		// Nudge dots apart until none overlap, keeping left and right mirrored.
		const gap = Math.max(this.radius * 2 + 2, spacing * 0.86);
		const twin = new Map();
		world.neurons.forEach((n, i) => {
			if (n.side === 1) {
				const other = world.neurons.findIndex((m) => m.side === -1 && m.name === n.name.slice(0, -1) + 'L');
				if (other >= 0) twin.set(i, other);
			}
		});
		for (let pass = 0; pass < 180; pass++) {
			for (let i = 0; i < points.length; i++) {
				const p = points[i];
				for (let j = i + 1; j < points.length; j++) {
					const q = points[j];
					const dy = q.y - p.y;
					if (dy > gap || dy < -gap) continue;
					let dx = q.x - p.x;
					let d = Math.hypot(dx, dy);
					if (d >= gap) continue;
					if (d < 0.01) {
						dx = (i % 2 ? 1 : -1) * 0.5;
						d = 0.5;
					}
					const push = ((gap - d) / d) * 0.5;
					p.x -= dx * push;
					p.y -= dy * push;
					q.x += dx * push;
					q.y += dy * push;
				}
			}
			for (let i = 0; i < points.length; i++) {
				const p = points[i];
				p.x += (homes[i].x - p.x) * 0.012;
				p.y += (homes[i].y - p.y) * 0.02;
				const limit = outline(clamp(p.y / bodyH, 0, 1)) * bodyW - this.radius - 3;
				p.x = clamp(p.x, -limit, limit);
				p.y = clamp(p.y, this.radius + 5, bodyH - this.radius - 3);
			}
			for (const [r, l] of twin) {
				const x = (points[r].x - points[l].x) / 2;
				const y = (points[r].y + points[l].y) / 2;
				points[r].x = Math.max(x, this.radius + 0.5);
				points[l].x = -points[r].x;
				points[r].y = points[l].y = y;
			}
		}
		this.points = points.map((p) => place(p.y, p.x));
	}

	/** Read the palette again after the tone changes. */
	restyle() {
		const css = getComputedStyle(document.documentElement);
		const get = (n) => css.getPropertyValue(n).trim();
		this.colors = { sensory: get('--sensory'), inter: get('--inter'), motor: get('--motor') };
		this.label = get('--label');
		this.faint = get('--fill');
		this.edge = get('--label-3');
		this.glow = {};
		for (const type in this.colors) {
			const c = document.createElement('canvas');
			c.width = c.height = 64;
			const g = c.getContext('2d');
			const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
			const rgb = [1, 3, 5].map((k) => parseInt(this.colors[type].slice(k, k + 2), 16)).join(', ');
			grad.addColorStop(0, `rgba(${rgb}, 1)`);
			grad.addColorStop(0.35, `rgba(${rgb}, 0.34)`);
			grad.addColorStop(1, `rgba(${rgb}, 0)`);
			g.fillStyle = grad;
			g.fillRect(0, 0, 64, 64);
			this.glow[type] = c;
		}
	}

	draw(dt, time) {
		if (!this.points) this.layout();
		if (!this.points) return;
		if (!this.colors) this.restyle();
		const { ctx, world, points, radius, dpr, selected, filter } = this;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, this.width, this.height);
		this.drawOutline();

		const linked = new Set();
		if (selected >= 0) {
			for (const l of this.links.out) linked.add(l.index);
			for (const l of this.links.in) linked.add(l.index);
		}

		const ease = 1 - Math.exp(-dt * 12);
		for (let i = 0; i < points.length; i++) {
			const n = world.neurons[i];
			let want = 1;
			if (filter && !filter.has(n.type)) want = 0.12;
			if (selected >= 0 && i !== selected && !linked.has(i)) want = Math.min(want, 0.2);
			this.emphasis[i] += (want - this.emphasis[i]) * ease;
		}

		this.linkFade += (1 - this.linkFade) * (1 - Math.exp(-dt * 8));
		if (selected >= 0) this.drawLinks(time);

		for (let i = 0; i < points.length; i++) {
			const p = points[i];
			const n = world.neurons[i];
			const e = this.emphasis[i];
			const a = world.activity[i];
			if (world.silenced.has(n.id)) {
				ctx.globalAlpha = 0.85 * e;
				ctx.strokeStyle = this.edge;
				ctx.lineWidth = 1.2;
				ctx.beginPath();
				ctx.arc(p.x, p.y, radius - 0.4, 0, Math.PI * 2);
				ctx.stroke();
				continue;
			}
			if (a > 0.12) {
				const g = radius * (2.2 + 3 * a);
				ctx.globalAlpha = Math.min(1, a * 0.85) * e;
				ctx.drawImage(this.glow[n.type], p.x - g, p.y - g, g * 2, g * 2);
			}
			ctx.globalAlpha = (0.34 + 0.66 * Math.min(1, a * 1.25)) * e;
			ctx.fillStyle = this.colors[n.type];
			ctx.beginPath();
			ctx.arc(p.x, p.y, radius * (0.86 + 0.32 * a), 0, Math.PI * 2);
			ctx.fill();
		}

		for (const i of [this.hover, selected]) {
			if (i < 0) continue;
			const p = points[i];
			ctx.globalAlpha = i === selected ? 1 : 0.7;
			ctx.strokeStyle = this.label;
			ctx.lineWidth = i === selected ? 2 : 1.5;
			ctx.beginPath();
			ctx.arc(p.x, p.y, radius + 3.4, 0, Math.PI * 2);
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
	}

	drawOutline() {
		const { ctx } = this;
		const { bodyH, bodyW, place } = this.frame;
		ctx.beginPath();
		const steps = 120;
		for (const side of [-1, 1]) {
			for (let k = 0; k <= steps; k++) {
				// Closer together at the ends, where the outline turns quickly.
				const u = 0.5 - 0.5 * Math.cos((k / steps) * Math.PI);
				const t = side < 0 ? u : 1 - u;
				const p = place(t * bodyH, side * outline(t) * bodyW);
				ctx.lineTo(p.x, p.y);
			}
		}
		ctx.closePath();
		ctx.globalAlpha = 0.75;
		ctx.fillStyle = this.faint;
		ctx.fill();
	}

	drawLinks(time) {
		const { ctx, points, selected, world } = this;
		const from = points[selected];
		const strongest = Math.max(1, ...this.links.out.map((l) => l.weight), ...this.links.in.map((l) => l.weight));
		ctx.lineCap = 'round';

		const curve = (a, b) => {
			const mx = (a.x + b.x) / 2;
			const my = (a.y + b.y) / 2;
			const pull = 0.16 * Math.sign(b.y - a.y || 1);
			return { x: mx + (b.y - a.y) * pull * 0.6, y: my - (b.x - a.x) * pull * 0.6 };
		};
		const at = (a, c, b, t) => ({
			x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
			y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
		});

		const draw = (links, outgoing) => {
			for (const l of links) {
				const other = points[l.index];
				const a = outgoing ? from : other;
				const b = outgoing ? other : from;
				const c = curve(a, b);
				const w = l.weight / strongest;
				ctx.globalAlpha = (0.12 + 0.4 * w) * this.linkFade * (outgoing ? 1 : 0.7);
				ctx.strokeStyle = outgoing ? this.colors[world.neurons[selected].type] : this.edge;
				ctx.lineWidth = 0.8 + 2 * w;
				ctx.beginPath();
				ctx.moveTo(a.x, a.y);
				ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
				ctx.stroke();

				// Signals travel along the line while the sender is active.
				const sender = world.activity[outgoing ? selected : l.index];
				if (sender > 0.3) {
					const t = (time * 0.9 + l.index * 0.137) % 1;
					const p = at(a, c, b, t);
					ctx.globalAlpha = sender * Math.sin(t * Math.PI) * (0.4 + 0.6 * w);
					ctx.fillStyle = this.label;
					ctx.beginPath();
					ctx.arc(p.x, p.y, 1.1 + w, 0, Math.PI * 2);
					ctx.fill();
				}
			}
		};
		draw(this.links.in.slice(0, 36), false);
		draw(this.links.out.slice(0, 36), true);
		ctx.globalAlpha = 1;
	}
}
