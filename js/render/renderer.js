/**
 * Draws the microscope view.
 *
 * Dish and food go to one buffer. The worm is drawn into another so it can
 * refract what lies beneath it. Neurons are added on top. A blur chain feeds
 * both the bloom and the glass, and the composite puts the interface's glass
 * over the live scene so it bends whatever passes behind it.
 */

import { createNoise, createProgram, Target } from './gl.js';
import { RINGS, SAMPLES, CAP, Spine } from './spine.js';
import * as glsl from './shaders.js';
import { DISH_RADIUS, MAX_FOOD, foodRadius } from '../sim/world.js';
import { LENGTH, radiusAt } from '../sim/body.js';

const TRACK_SIZE = 1536;
const MAX_QUADS = MAX_FOOD + 16;
const CORD = 64;
/** Where the tail half of the ribbon ends, so the head can refract it. */
const SPLIT = (CAP + (SAMPLES >> 1)) * 2;

/** The head holds two thirds of the neurons. Give them a little more room. */
function spread(s) {
	if (s < 0.1 || s > 0.42) return s;
	return s < 0.21 ? 0.1 + ((s - 0.1) / 0.11) * 0.16 : 0.26 + ((s - 0.21) / 0.21) * 0.16;
}

/** Neuron colors on a dark field, brightened steps of the validated hues. */
const TINT = {
	sensory: [0.2, 0.9, 0.62],
	inter: [0.36, 0.62, 1.0],
	motor: [1.0, 0.5, 0.24],
};

export class Renderer {
	constructor(canvas, world) {
		const gl = canvas.getContext('webgl2', {
			alpha: false,
			antialias: false,
			depth: false,
			powerPreference: 'high-performance',
		});
		if (!gl) throw new Error('no-webgl2');
		this.canvas = canvas;
		this.gl = gl;
		this.world = world;
		this.spine = new Spine();
		this.light = [1, 0, 0];
		this.glass = [];
		this.dim = 0;
		this.fade = 1;
		this.solid = 0;
		this.ripples = [];
		this.showNeurons = 0;
		this.trackAge = 0;
		this.pump = 0;
		this.build();
	}

	build() {
		const { gl, world } = this;
		const float = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
		const color = float
			? { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT }
			: { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
		const red = { internal: gl.R8, format: gl.RED, type: gl.UNSIGNED_BYTE };

		this.programs = {
			dish: createProgram(gl, glsl.FULLSCREEN_VS, glsl.DISH_FS),
			quad: createProgram(gl, glsl.QUAD_VS, glsl.QUAD_FS),
			track: createProgram(gl, glsl.TRACK_VS, glsl.TRACK_FS),
			worm: createProgram(gl, glsl.WORM_VS, glsl.WORM_FS),
			neuron: createProgram(gl, glsl.NEURON_VS, glsl.NEURON_FS),
			down: createProgram(gl, glsl.FULLSCREEN_VS, glsl.DOWN_FS),
			up: createProgram(gl, glsl.FULLSCREEN_VS, glsl.UP_FS),
			composite: createProgram(gl, glsl.FULLSCREEN_VS, glsl.COMPOSITE_FS),
		};

		this.noise = createNoise(gl);
		this.base = new Target(gl, color);
		this.scene = new Target(gl, color);
		this.downs = Array.from({ length: 5 }, () => new Target(gl, color));
		this.ups = Array.from({ length: 4 }, () => new Target(gl, color));
		this.soft = new Target(gl, color);
		this.tracks = new Target(gl, red);
		this.tracks.resize(TRACK_SIZE, TRACK_SIZE);

		this.empty = gl.createVertexArray();

		// The body, as one ribbon.
		this.wormArray = gl.createVertexArray();
		this.wormBuffer = gl.createBuffer();
		gl.bindVertexArray(this.wormArray);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.wormBuffer);
		gl.bufferData(gl.ARRAY_BUFFER, this.spine.vertices.byteLength, gl.DYNAMIC_DRAW);
		const stride = 6 * 4;
		[[0, 2, 0], [1, 1, 8], [2, 1, 12], [3, 2, 16]].forEach(([loc, size, offset]) => {
			gl.enableVertexAttribArray(loc);
			gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
		});

		const instanced = (count) => {
			const array = gl.createVertexArray();
			const buffer = gl.createBuffer();
			const data = new Float32Array(count * 8);
			gl.bindVertexArray(array);
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
			for (const loc of [0, 1]) {
				gl.enableVertexAttribArray(loc);
				gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, loc * 16);
				gl.vertexAttribDivisor(loc, 1);
			}
			return { array, buffer, data };
		};
		this.quads = instanced(MAX_QUADS);
		this.cells = instanced(world.neurons.length);

		// Where each neuron sits across the body. Left and right overlap when
		// seen from the side, so nudge them apart and tuck one behind.
		this.placement = world.neurons.map((n, i) => {
			const jitter = Math.sin(i * 12.9898) * 43758.5453;
			const scatter = jitter - Math.floor(jitter) - 0.5;
			const onMidline = n.side === 0;
			return {
				s: spread(n.s) + (onMidline ? 0 : n.side * 0.0022),
				across: Math.max(-0.84, Math.min(0.84, n.dv * 1.05 + (onMidline ? 0 : scatter * 0.3 + n.side * 0.08))),
				depth: onMidline ? 0.8 : n.side < 0 ? 1 : 0.35,
				tint: TINT[n.type],
			};
		});

		this.cordData = new Uint8Array(CORD * 4);
		this.cordLevels = new Float32Array(CORD * 3);
		this.cord = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, this.cord);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, CORD, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.cordData);
		for (const [k, v] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
		]) gl.texParameteri(gl.TEXTURE_2D, k, v);
		gl.bindVertexArray(null);
	}

	resize(width, height, dpr) {
		const w = Math.max(1, Math.round(width * dpr));
		const h = Math.max(1, Math.round(height * dpr));
		this.dpr = dpr;
		if (this.canvas.width !== w || this.canvas.height !== h) {
			this.canvas.width = w;
			this.canvas.height = h;
		}
		this.base.resize(w, h);
		this.scene.resize(w, h);
		this.downs.forEach((t, i) => t.resize(w / 2 ** (i + 1), h / 2 ** (i + 1)));
		this.ups.forEach((t, i) => t.resize(w / 2 ** (i + 1), h / 2 ** (i + 1)));
		this.soft.resize(w / 2, h / 2);
	}

	ripple(x, y, size = 46) {
		this.ripples.push({ x, y, size, age: 0 });
		if (this.ripples.length > 12) this.ripples.shift();
	}

	clearTracks() {
		const { gl } = this;
		this.tracks.bind();
		gl.clearColor(0, 0, 0, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	/** Screen position, in CSS pixels, of a neuron by its index. */
	locate(index, camera) {
		const p = this.placement[index];
		const w = this.spine.at(p.s, p.across * radiusAt(p.s));
		return camera.toScreen(w.x, w.y);
	}

	draw(camera, { alpha = 1, dt = 0, time = 0, simulated = 0, glass = true } = {}) {
		const { gl, world, spine } = this;
		if (gl.isContextLost()) return;
		spine.update(world.body, alpha);

		gl.bindBuffer(gl.ARRAY_BUFFER, this.wormBuffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, spine.vertices);
		this.updateQuads(dt);
		this.updateNeurons();

		const pumping = world.eating ? Math.max(0, Math.sin(world.pump * Math.PI * 2)) : 0;
		this.pump += (pumping - this.pump) * 0.4;

		this.drawTracks(simulated);
		this.drawDish(camera, time);
		this.drawFood(camera);
		this.drawWorm(camera, time);
		this.drawNeurons(camera);
		this.blur();
		this.composite(glass);
	}

	use(name, camera) {
		const { gl } = this;
		const { program, u } = this.programs[name];
		gl.useProgram(program);
		if (camera) {
			gl.uniform2f(u.uView, this.canvas.width, this.canvas.height);
			gl.uniform2f(u.uCamera, camera.x, camera.y);
			gl.uniform2f(u.uCenter, camera.centerX * this.dpr, camera.centerY * this.dpr);
			gl.uniform1f(u.uScale, camera.scale * this.dpr);
		}
		if (u.uLight) gl.uniform3f(u.uLight, ...this.light);
		return u;
	}

	texture(unit, texture, location) {
		const { gl } = this;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.uniform1i(location, unit);
	}

	updateQuads(dt) {
		const { data, buffer } = this.quads;
		let n = 0;
		const push = (...values) => data.set(values, n++ * 8);

		for (const f of this.world.food) {
			// Settles with a little overshoot, like a drop landing.
			const t = f.age;
			const pop = 1 - Math.exp(-t * 11) * Math.cos(t * 15);
			push(f.x, f.y, Math.max(0.01, foodRadius(f) * pop), 0, f.amount, t, f.seed, 0);
		}
		this.foodCount = n;
		for (const r of this.ripples) {
			r.age += dt / 0.62;
			const eased = 1 - (1 - Math.min(1, r.age)) ** 3;
			push(r.x, r.y, r.size, 1, 0, eased, 0, 0);
		}
		this.ripples = this.ripples.filter((r) => r.age < 1);
		this.rippleCount = n - this.foodCount;

		const { gl } = this;
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * 8);
	}

	updateNeurons() {
		const { gl, world, spine, placement, cordLevels, cordData } = this;
		const { data, buffer } = this.cells;
		cordLevels.fill(0);
		for (let i = 0; i < placement.length; i++) {
			const p = placement[i];
			const n = world.neurons[i];
			const level = world.activity[i];
			const at = spine.at(p.s, p.across * radiusAt(p.s));
			const silenced = world.silenced.has(n.id) ? 1 : 0;
			data.set([at.x, at.y, silenced ? 0 : level, silenced, ...p.tint, p.depth], i * 8);

			if (silenced) continue;
			const bin = Math.min(CORD - 1, Math.floor(n.s * CORD));
			const channel = n.s > 0.195 && n.s < 0.94 ? (n.cls[0] === 'D' || n.cls === 'AS' ? 1 : 0) : 2;
			for (let k = -3; k <= 3; k++) {
				const b = bin + k;
				if (b < 0 || b >= CORD) continue;
				cordLevels[b * 3 + channel] += level * Math.exp(-(k * k) / 3) * (channel === 2 ? 0.035 : 0.34);
			}
		}
		for (let b = 0; b < CORD; b++) {
			for (let c = 0; c < 3; c++) cordData[b * 4 + c] = Math.min(255, cordLevels[b * 3 + c] * 255);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
		gl.bindTexture(gl.TEXTURE_2D, this.cord);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CORD, 1, gl.RGBA, gl.UNSIGNED_BYTE, cordData);
	}

	drawTracks(simulated) {
		const { gl } = this;
		this.tracks.bind();
		gl.enable(gl.BLEND);

		// Agar slowly recovers: one level of 256 every third of a second.
		this.trackAge += simulated;
		if (this.trackAge > 0.33) {
			const steps = Math.min(20, Math.floor(this.trackAge / 0.33));
			this.trackAge -= steps * 0.33;
			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(0, 0, TRACK_SIZE, TRACK_SIZE);
			gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
			gl.blendFunc(gl.ONE, gl.ONE);
			this.fill(steps / 255);
			gl.disable(gl.SCISSOR_TEST);
		}

		gl.blendEquation(gl.MAX);
		gl.blendFunc(gl.ONE, gl.ONE);
		const u = this.use('track');
		gl.uniform1f(u.uRadius, DISH_RADIUS);
		gl.bindVertexArray(this.wormArray);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, RINGS * 2);
		gl.blendEquation(gl.FUNC_ADD);
		gl.disable(gl.BLEND);
	}

	/** Draw a flat value over the bound target with the current blend mode. */
	fill(value) {
		const { gl } = this;
		this.programs.fill ??= createProgram(
			gl,
			glsl.FULLSCREEN_VS,
			'uniform float uValue; in vec2 vUv; out vec4 outColor; void main() { outColor = vec4(uValue); }',
		);
		const u = this.use('fill');
		gl.uniform1f(u.uValue, value);
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	drawDish(camera, time) {
		const { gl } = this;
		this.base.bind();
		const u = this.use('dish', camera);
		this.texture(0, this.noise, u.uNoise);
		this.texture(1, this.tracks.texture, u.uTracks);
		gl.uniform1f(u.uRadius, DISH_RADIUS);
		gl.uniform1f(u.uTime, time);
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	drawFood(camera) {
		const { gl } = this;
		if (!this.foodCount && !this.rippleCount) return;
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const u = this.use('quad', camera);
		this.texture(0, this.noise, u.uNoise);
		gl.bindVertexArray(this.quads.array);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.foodCount + this.rippleCount);
		gl.disable(gl.BLEND);
	}

	copy(from, to) {
		const { gl } = this;
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.framebuffer);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.framebuffer);
		gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
	}

	drawWorm(camera, time) {
		const { gl } = this;
		const half = (first, count) => {
			this.scene.bind();
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			const u = this.use('worm', camera);
			this.texture(0, this.base.texture, u.uScene);
			this.texture(1, this.noise, u.uNoise);
			this.texture(2, this.cord, u.uCord);
			gl.uniform1f(u.uTime, time);
			gl.uniform1f(u.uPump, this.pump);
			gl.uniform1f(u.uLength, LENGTH);
			gl.bindVertexArray(this.wormArray);
			gl.drawArrays(gl.TRIANGLE_STRIP, first, count);
			gl.disable(gl.BLEND);
		};
		this.copy(this.base, this.scene);
		half(0, SPLIT + 2);
		// The front half sees the back half through itself.
		this.copy(this.scene, this.base);
		half(SPLIT, RINGS * 2 - SPLIT);
	}

	drawNeurons(camera) {
		const amount = Math.max(this.light[2], this.showNeurons);
		if (amount < 0.004) return;
		const { gl } = this;
		this.scene.bind();
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		const u = this.use('neuron', camera);
		gl.uniform1f(u.uAmount, amount);
		gl.bindVertexArray(this.cells.array);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.placement.length);
		gl.disable(gl.BLEND);
	}

	blur() {
		const { gl } = this;
		gl.bindVertexArray(this.empty);
		const pass = (name, from, to) => {
			to.bind();
			const u = this.use(name);
			this.texture(0, from.texture, u.uTex);
			const t = name === 'down' ? from : to;
			gl.uniform2f(u.uTexel, 1 / t.width, 1 / t.height);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		};
		let from = this.scene;
		for (const to of this.downs) {
			pass('down', from, to);
			from = to;
		}
		pass('up', this.downs[2], this.soft);
		from = this.downs[4];
		for (let i = 3; i >= 1; i--) {
			pass('up', from, this.ups[i]);
			from = this.ups[i];
		}
		this.heavy = this.ups[1];
	}

	composite(withGlass) {
		const { gl, dpr } = this;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, this.canvas.width, this.canvas.height);
		const u = this.use('composite');
		this.texture(0, this.scene.texture, u.uScene);
		this.texture(1, this.soft.texture, u.uSoft);
		this.texture(2, this.heavy.texture, u.uHeavy);
		this.texture(3, this.noise, u.uNoise);
		gl.uniform2f(u.uView, this.canvas.width, this.canvas.height);
		gl.uniform1f(u.uDpr, dpr);
		gl.uniform1f(u.uBloom, this.light[1] * 0.20 + this.light[2] * 0.95);
		gl.uniform1f(u.uDim, withGlass ? this.dim : 0);
		gl.uniform1f(u.uFade, withGlass ? this.fade : 0);
		gl.uniform1f(u.uSolid, this.solid);

		const panels = withGlass ? this.glass.slice(0, glsl.MAX_GLASS) : [];
		const rects = new Float32Array(glsl.MAX_GLASS * 4);
		const looks = new Float32Array(glsl.MAX_GLASS * 4);
		panels.forEach((p, i) => {
			rects.set([(p.x + p.width / 2) * dpr, (p.y + p.height / 2) * dpr, (p.width / 2) * dpr, (p.height / 2) * dpr], i * 4);
			looks.set([p.radius * dpr, p.frost, p.presence, p.above ? 1 : 0], i * 4);
		});
		gl.uniform1i(u.uCount, panels.length);
		gl.uniform4fv(u.uRect, rects);
		gl.uniform4fv(u.uLook, looks);
		gl.bindVertexArray(this.empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
}
