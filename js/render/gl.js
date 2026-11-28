/** Small WebGL 2 helpers. */

export function createProgram(gl, vertex, fragment) {
	const compile = (type, source) => {
		const shader = gl.createShader(type);
		gl.shaderSource(shader, `#version 300 es\nprecision highp float;\n${source}`);
		gl.compileShader(shader);
		return shader;
	};
	const vs = compile(gl.VERTEX_SHADER, vertex);
	const fs = compile(gl.FRAGMENT_SHADER, fragment);
	const program = gl.createProgram();
	gl.attachShader(program, vs);
	gl.attachShader(program, fs);
	gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
		const log = [vs, fs].map((s) => gl.getShaderInfoLog(s)).join('\n');
		throw new Error(`Shader failed: ${log}${gl.getProgramInfoLog(program)}`);
	}
	gl.deleteShader(vs);
	gl.deleteShader(fs);

	const uniforms = {};
	const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
	for (let i = 0; i < count; i++) {
		const { name } = gl.getActiveUniform(program, i);
		uniforms[name.replace('[0]', '')] = gl.getUniformLocation(program, name);
	}
	return { program, u: uniforms };
}

export class Target {
	constructor(gl, format) {
		this.gl = gl;
		this.format = format;
		this.texture = gl.createTexture();
		this.framebuffer = gl.createFramebuffer();
		this.width = 0;
		this.height = 0;
	}

	resize(width, height) {
		width = Math.max(1, Math.round(width));
		height = Math.max(1, Math.round(height));
		if (width === this.width && height === this.height) return;
		const { gl, format } = this;
		this.width = width;
		this.height = height;
		gl.bindTexture(gl.TEXTURE_2D, this.texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, format.internal, width, height, 0, format.format, format.type, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
	}

	bind() {
		this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.framebuffer);
		this.gl.viewport(0, 0, this.width, this.height);
	}
}

/** A tileable noise texture: two octave-rich smooth channels and two white ones. */
export function createNoise(gl, size = 256) {
	const data = new Uint8Array(size * size * 4);
	let seed = 1234567;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

	const smooth = (cells) => {
		const grid = Float32Array.from({ length: cells * cells }, random);
		return (x, y) => {
			const fx = (x / size) * cells;
			const fy = (y / size) * cells;
			const ix = Math.floor(fx);
			const iy = Math.floor(fy);
			const tx = fx - ix;
			const ty = fy - iy;
			const ux = tx * tx * (3 - 2 * tx);
			const uy = ty * ty * (3 - 2 * ty);
			const at = (a, b) => grid[(b % cells) * cells + (a % cells)];
			const top = at(ix, iy) * (1 - ux) + at(ix + 1, iy) * ux;
			const bottom = at(ix, iy + 1) * (1 - ux) + at(ix + 1, iy + 1) * ux;
			return top * (1 - uy) + bottom * uy;
		};
	};
	const octaves = (base) => [smooth(base), smooth(base * 2), smooth(base * 4), smooth(base * 8)];
	const a = octaves(8);
	const b = octaves(16);
	const sum = (set, x, y) => set[0](x, y) * 0.5 + set[1](x, y) * 0.26 + set[2](x, y) * 0.15 + set[3](x, y) * 0.09;

	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const i = (y * size + x) * 4;
			data[i] = sum(a, x, y) * 255;
			data[i + 1] = sum(b, x, y) * 255;
			data[i + 2] = random() * 255;
			data[i + 3] = random() * 255;
		}
	}

	const texture = gl.createTexture();
	gl.bindTexture(gl.TEXTURE_2D, texture);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
	gl.generateMipmap(gl.TEXTURE_2D);
	return texture;
}
