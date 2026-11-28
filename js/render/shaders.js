/** GLSL for the microscope. Colors are display-referred throughout. */

const COMMON = `
float sq(float x) { return x * x; }
uniform vec2 uView;      // drawing buffer size
uniform vec2 uCamera;    // world point at uCenter
uniform vec2 uCenter;    // in pixels, y down
uniform float uScale;    // pixels per world unit
vec2 toClip(vec2 world) {
	vec2 px = (world - uCamera) * uScale + uCenter;
	return vec2(px.x / uView.x * 2.0 - 1.0, 1.0 - px.y / uView.y * 2.0);
}
vec2 toWorld(vec2 frag) {
	return (vec2(frag.x, uView.y - frag.y) - uCenter) / uScale + uCamera;
}
`;

export const FULLSCREEN_VS = `
out vec2 vUv;
void main() {
	vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	vUv = p;
	gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The dish

export const DISH_FS = `
${COMMON}
uniform sampler2D uNoise;
uniform sampler2D uTracks;
uniform float uRadius;
uniform vec3 uLight;     // weights: brightfield, darkfield, fluorescence
uniform float uTime;
in vec2 vUv;
out vec4 outColor;

float track(vec2 world) {
	return texture(uTracks, world / (uRadius * 2.0) + 0.5).r;
}

void main() {
	vec2 w = toWorld(gl_FragCoord.xy);
	float d = length(w);
	float px = 1.0 / uScale;
	float inside = 1.0 - smoothstep(-px, px, d - uRadius);

	// Illumination is centerd on the field of view, like a condenser.
	vec2 q = (gl_FragCoord.xy - 0.5 * uView) / max(uView.x, uView.y);
	float field = dot(q, q);

	vec4 n1 = texture(uNoise, w * 0.0021);
	vec4 n2 = texture(uNoise, w * 0.0113 + 0.31);
	vec4 n3 = texture(uNoise, w * 0.052);
	float agar = (n1.r - 0.5) * 0.6 + (n2.g - 0.5) * 0.4;
	float grain = (n3.g - 0.5) * (1.0 - smoothstep(5.0, 14.0, uScale));

	// Grooves the worm has pressed into the agar.
	float e = max(0.6, px * 1.2);
	float t0 = track(w);
	vec2 slope = vec2(track(w + vec2(e, 0.0)) - track(w - vec2(e, 0.0)), track(w + vec2(0.0, e)) - track(w - vec2(0.0, e))) * inside;
	float relief = dot(slope, normalize(vec2(-0.7, -1.0)));

	float rim = d - uRadius;
	float meniscus = exp(-max(0.0, -rim) / 16.0);

	vec3 col = vec3(0.0);

	if (uLight.x > 0.0) {
		vec3 c = mix(vec3(0.948, 0.951, 0.950), vec3(0.872, 0.884, 0.893), smoothstep(0.0, 0.36, field));
		c += agar * vec3(0.030, 0.029, 0.027) + grain * 0.010;
		c += relief * 0.16;
		c -= t0 * 0.012;
		c -= meniscus * vec3(0.105, 0.098, 0.092) * inside;
		// Plastic wall, then the bench beyond it.
		vec3 bench = mix(vec3(0.835, 0.845, 0.852), vec3(0.79, 0.80, 0.81), smoothstep(0.0, 0.4, field));
		float wall = smoothstep(0.0, 2.0, rim) * (1.0 - smoothstep(15.0, 17.0, rim));
		bench -= 0.10 * exp(-max(0.0, rim - 16.0) / 34.0);
		vec3 side = mix(vec3(0.80, 0.812, 0.82), vec3(0.965, 0.97, 0.972), smoothstep(1.0, 8.0, rim) - smoothstep(9.0, 15.0, rim));
		float lit = dot(normalize(w + 1e-4), normalize(vec2(-0.6, -0.8)));
		side += lit * 0.035;
		vec3 outer = mix(bench, side, wall);
		c = mix(outer, c, inside);
		col += c * uLight.x;
	}
	if (uLight.y > 0.0) {
		vec3 c = mix(vec3(0.040, 0.046, 0.054), vec3(0.012, 0.014, 0.018), smoothstep(0.0, 0.34, field));
		c += agar * vec3(0.012, 0.014, 0.017);
		// Dust caught in the beam.
		vec2 cell = floor(w / 17.0);
		vec4 rnd = texelFetch(uNoise, ivec2(mod(cell, 256.0)), 0);
		vec2 center = (cell + 0.2 + 0.6 * rnd.ba) * 17.0;
		float soft = 0.35 + 1.5 * rnd.r * rnd.r;
		float mote = exp(-dot(w - center, w - center) / (soft * soft)) * step(0.62, rnd.b) * rnd.a;
		c += mote * vec3(0.30, 0.34, 0.40) * (0.22 / soft);
		c += abs(relief) * vec3(0.16, 0.18, 0.21) + t0 * 0.010;
		c += meniscus * vec3(0.050, 0.058, 0.068) * inside;
		float wall = exp(-sq((rim - 2.0) / 1.6)) * 0.55 + exp(-sq((rim - 15.0) / 1.3)) * 0.32;
		float lit = 0.55 + 0.45 * dot(normalize(w + 1e-4), normalize(vec2(-0.6, -0.8)));
		vec3 outer = vec3(0.010, 0.012, 0.015) + wall * lit * vec3(0.36, 0.41, 0.48);
		c = mix(outer, c, inside);
		col += c * uLight.y;
	}
	if (uLight.z > 0.0) {
		vec3 c = mix(vec3(0.010, 0.018, 0.022), vec3(0.002, 0.004, 0.006), smoothstep(0.0, 0.3, field));
		c += agar * vec3(0.003, 0.006, 0.007);
		c += abs(relief) * vec3(0.012, 0.030, 0.034) + t0 * vec3(0.002, 0.005, 0.006);
		c += meniscus * vec3(0.008, 0.018, 0.022) * inside;
		float wall = exp(-sq((rim - 2.0) / 1.6)) * 0.5 + exp(-sq((rim - 15.0) / 1.3)) * 0.25;
		vec3 outer = vec3(0.001, 0.002, 0.003) + wall * vec3(0.03, 0.07, 0.08);
		c = mix(outer, c, inside);
		col += c * uLight.z;
	}
	outColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Quads: food and touch ripples

export const QUAD_VS = `
${COMMON}
layout(location = 0) in vec4 aShape;  // x, y, radius, kind
layout(location = 1) in vec4 aData;   // amount, age, seed, spare
out vec2 vP;
flat out vec4 vShape;
flat out vec4 vData;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	vP = corner * 1.8;
	vShape = aShape;
	vData = aData;
	gl_Position = vec4(toClip(aShape.xy + vP * aShape.z), 0.0, 1.0);
}
`;

export const QUAD_FS = `
float sq(float x) { return x * x; }
uniform sampler2D uNoise;
uniform vec3 uLight;
uniform float uScale;
in vec2 vP;
flat in vec4 vShape;
flat in vec4 vData;
out vec4 outColor;

void main() {
	float d = length(vP);
	float ang = atan(vP.y, vP.x);

	if (vShape.w > 0.5) {
		// A ripple spreading from a touch.
		float age = vData.y;
		float ring = exp(-sq((d - age) / 0.10)) * (1.0 - age) * (1.0 - age);
		float a = ring * 0.5;
		vec3 c = mix(vec3(1.0), vec3(0.10, 0.12, 0.14), uLight.x);
		outColor = vec4(c * a, a);
		return;
	}

	// A colony of bacteria: domed, lobed at the edge, grainy inside.
	float seed = vData.z * 37.0;
	float wobble = texture(uNoise, vec2(cos(ang), sin(ang)) * 0.045 + vec2(vData.z, vData.z * 1.7)).r - 0.5;
	float edge = 1.0 + wobble * 0.16;
	float r = d / edge;
	float aa = 1.6 / (vShape.z * uScale);
	float body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
	float halo = exp(-max(0.0, r - 1.0) * 7.0) * (1.0 - body);
	float dome = sqrt(max(0.0, 1.0 - r * r));
	float shine = exp(-dot(vP / edge - vec2(-0.34, -0.46), vP / edge - vec2(-0.34, -0.46)) / 0.035);
	vec2 np = vP * vShape.z;
	float grain = texture(uNoise, np * 0.045 + seed).g;
	float fine = texture(uNoise, np * 0.16 + seed * 2.0).g;
	float ridge = exp(-sq((r - 0.92) / 0.07));
	vec2 n = vP / max(d, 1e-3) * (1.0 - dome);
	float lit = dot(n, normalize(vec2(-0.6, -0.8)));

	vec3 col = vec3(0.0);
	float alpha = 0.0;

	// Brightfield: cream, slightly denser at the rim.
	vec3 bf = vec3(0.955, 0.915, 0.800) + (grain - 0.5) * 0.10 + (fine - 0.5) * 0.05 + lit * 0.11;
	bf -= ridge * vec3(0.10, 0.11, 0.14);
	bf += shine * 0.10;
	float abf = body * (0.66 + 0.22 * ridge);
	col += (bf * abf + vec3(0.0)) * uLight.x;
	alpha += (abf + halo * 0.06) * uLight.x;

	// Darkfield: every cell scatters.
	vec3 df = vec3(0.60, 0.57, 0.50) * (0.20 + 0.55 * grain * grain + 0.45 * smoothstep(0.55, 0.8, fine)) + ridge * vec3(0.50, 0.48, 0.42) * (0.55 + 0.45 * lit) + shine * 0.16;
	float adf = body * 0.72;
	col += (df * body + halo * vec3(0.10, 0.095, 0.08)) * uLight.y;
	alpha += adf * uLight.y;

	// Fluorescence: a faint blue glow of its own.
	vec3 fl = vec3(0.055, 0.12, 0.15) * (0.4 + grain) + ridge * vec3(0.05, 0.12, 0.14);
	col += (fl * body + halo * vec3(0.012, 0.03, 0.036)) * uLight.z;
	alpha += body * 0.5 * uLight.z;

	float born = smoothstep(0.0, 0.18, vData.y);
	outColor = vec4(col, alpha) * born;
}
`;

// ---------------------------------------------------------------------------
// The groove pressed into the agar as the body passes

export const TRACK_VS = `
uniform float uRadius;
layout(location = 0) in vec2 aPos;
layout(location = 1) in float aS;
layout(location = 2) in float aLat;
out float vLat;
out float vS;
void main() {
	vLat = aLat;
	vS = aS;
	gl_Position = vec4(aPos / uRadius, 0.0, 1.0);
}
`;

export const TRACK_FS = `
in float vLat;
in float vS;
out vec4 outColor;
void main() {
	float r = abs(vLat) / 6.4;
	float depth = exp(-r * r * 1.7);
	depth *= smoothstep(1.0, 0.86, vS) * smoothstep(0.0, 0.05, vS);
	outColor = vec4(depth * 0.85, 0.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// The worm

export const WORM_VS = `
${COMMON}
layout(location = 0) in vec2 aPos;
layout(location = 1) in float aS;
layout(location = 2) in float aLat;
layout(location = 3) in vec2 aNormal;
out float vS;
out float vLat;
out vec2 vN;
void main() {
	vS = aS;
	vLat = aLat;
	vN = aNormal;
	gl_Position = vec4(toClip(aPos), 0.0, 1.0);
}
`;

export const WORM_FS = `
${COMMON}
uniform sampler2D uScene;
uniform sampler2D uNoise;
uniform sampler2D uCord;
uniform vec3 uLight;
uniform float uTime;
uniform float uPump;
uniform float uLength;
in float vS;
in float vLat;
in vec2 vN;
out vec4 outColor;

float radiusAt(float s) {
	float k = 1.0 - min(1.0, s / 0.05);
	float nose = sqrt(max(0.0, 1.0 - k * k * k));
	float neck = 1.0 - 0.24 * pow(max(0.0, 1.0 - s / 0.26), 1.6);
	float tail = s < 0.72 ? 1.0 : pow(max(0.0, 1.0 - pow(max(0.0, (s - 0.72) / 0.28), 1.7)), 1.15);
	float belly = 1.0 + 0.07 * exp(-sq((s - 0.5) / 0.22));
	return 7.6 * nose * neck * belly * tail;
}

float ellipse(vec2 p, vec2 c, vec2 r) {
	vec2 q = (p - c) / r;
	return (length(q) - 1.0) * min(r.x, r.y);
}
float capsule(vec2 p, float x0, float x1, float w) {
	float x = clamp(p.x, x0, x1);
	return length(p - vec2(x, 0.0)) - w;
}
float smin(float a, float b, float k) {
	float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
	return mix(b, a, h) - k * h * (1.0 - h);
}

void main() {
	float s = clamp(vS, 0.0, 1.0);
	float r = max(0.02, radiusAt(s));
	float over = (vS - s) * uLength;            // past the nose or tail
	float slope = (radiusAt(min(1.0, s + 0.004)) - radiusAt(max(0.0, s - 0.004))) / (0.008 * uLength);
	// Signed distance to the skin, corrected where the outline runs at a slant.
	float dist = (abs(vLat) - r) / sqrt(1.0 + slope * slope);
	float tip = vS * uLength;
	if (tip < 4.95) {
		// The nose is close to a half circle, whose distance is exact.
		float circle = length(vec2(vLat, 4.95 - tip)) - 4.95;
		dist = mix(circle, dist, smoothstep(0.4, 4.0, tip));
	} else if (over > 0.0) {
		dist = length(vec2(vLat, over)) - r;
	}
	float px = 1.0 / uScale;
	float cover = 1.0 - smoothstep(-px * 0.75, px * 0.75, dist);
	float fade = 1.0 - smoothstep(1.4, 3.0, dist);   // halos end before the ribbon does

	// Where we are across the body: 0 on the midline, 1 at the skin. The nose
	// is a dome, so there it runs outward from the middle of the dome instead.
	vec2 T = vec2(vN.y, -vN.x);                 // toward the tail
	float v = clamp(vLat / r, -1.0, 1.0);
	vec2 lean = vN * v;
	if (tip < 4.95) {
		vec2 dome = (vN * vLat - T * (4.95 - tip)) / 4.95;
		lean = mix(dome, lean, smoothstep(0.0, 4.95, tip));
	}
	float av = min(1.0, length(lean));
	float h = sqrt(max(0.0, 1.0 - av * av));
	vec2 p = vec2(s * uLength, vLat);           // body coordinates, units
	vec3 n3 = normalize(vec3(lean, h + 0.12));

	// --- Anatomy -----------------------------------------------------------
	float swell = 1.0 + 0.07 * uPump;
	float corpus = capsule(p, 4.5, 15.0, 2.0);
	float meta = ellipse(p, vec2(20.5, 0.0), vec2(5.2, 4.0 * swell));
	float isthmus = capsule(p, 24.0, 31.0, 1.35);
	float bulb = ellipse(p, vec2(35.4, 0.0), vec2(5.0, 4.5 * (2.0 - swell)));
	float pharynx = smin(smin(corpus, meta, 2.5), smin(isthmus, bulb, 2.0), 1.2);
	float inPharynx = smoothstep(px, -0.5 - px, pharynx);
	float pharynxEdge = exp(-sq(pharynx / 0.55));
	float lumen = exp(-sq(p.y / (0.35 + px * 0.4))) * smoothstep(1.0, 4.0, p.x) * (1.0 - smoothstep(38.0, 40.0, p.x));
	float grinder = exp(-dot((p - vec2(35.8 + uPump * 0.5, 0.0)) * vec2(0.9, 0.75), (p - vec2(35.8 + uPump * 0.5, 0.0)) * vec2(0.9, 0.75)) / 1.6);
	float stripe = 0.5 + 0.5 * sin(p.x * 5.0);

	float belly = exp(-sq((s - 0.5) / 0.1));
	float gutMid = 0.5 * sin(p.x * 0.11) - 1.9 * belly;
	float gutWide = 4.5 * smoothstep(39.0, 48.0, p.x) * (1.0 - smoothstep(178.0, 192.0, p.x)) * (r / 7.6) * (1.0 - 0.18 * belly);
	float gut = gutWide - abs(p.y - gutMid);
	float inGut = smoothstep(-0.5, 1.1, gut) * step(0.2, gutWide);
	float g1 = texture(uNoise, p * vec2(0.036, 0.042)).g;
	float g2 = texture(uNoise, p * vec2(0.104, 0.118) + 0.4).g;
	float granules = smoothstep(0.44, 0.76, g1 * 0.45 + g2 * 0.55);
	float cellX = (p.x - 48.0) / 14.5;
	vec2 nuc = vec2((fract(cellX) - 0.5) * 14.5, p.y - gutMid - 1.7 * (mod(floor(cellX), 2.0) * 2.0 - 1.0));
	float nucleus = (1.0 - smoothstep(1.15, 1.6, length(nuc))) * inGut;
	float gutLumen = exp(-sq((p.y - gutMid - 0.45 * sin(p.x * 0.42)) / 0.5)) * inGut;

	float egg = 1e3;
	for (int i = 0; i < 5; i++) {
		float fi = float(i);
		vec2 c = vec2(88.5 + fi * 6.9, 2.9 + 0.9 * sin(fi * 2.4));
		egg = min(egg, ellipse(p, c, vec2(3.4, 2.15)));
	}
	float inEgg = smoothstep(px, -px, egg);
	float eggEdge = exp(-sq(egg / 0.38));
	float eggCell = texture(uNoise, p * vec2(0.09, 0.09) + 0.7).r;

	float annuli = sin(p.x * 5.6) * smoothstep(3.5, 9.0, uScale);
	float tissue = texture(uNoise, p * vec2(0.014, 0.05) + 0.1).g - 0.5;

	vec3 col = vec3(0.0);
	float alpha = cover;

	vec2 light = normalize(vec2(-0.6, -0.8));
	float relief = dot(n3.xy, light);
	vec3 H = normalize(vec3(light, 1.35));
	float spec = pow(max(0.0, dot(n3, H)), 46.0);

	// --- Brightfield: a lens of clear jelly, lit from below ----------------
	if (uLight.x > 0.0) {
		vec2 off = lean * pow(av, 2.2) * r * 0.85 * uScale;
		vec2 uv = (gl_FragCoord.xy + vec2(-off.x, off.y)) / uView;
		vec3 bg = texture(uScene, uv).rgb;
		vec3 depth = vec3(0.070, 0.086, 0.112) * (0.35 + 0.65 * h);
		depth += inPharynx * vec3(0.075, 0.080, 0.088) * (0.8 + 0.2 * stripe);
		depth += inGut * h * vec3(0.135, 0.185, 0.265) * (0.45 + 0.85 * granules);
		depth += grinder * 0.16 + lumen * inPharynx * 0.07;
		depth -= nucleus * vec3(0.08, 0.11, 0.15) + gutLumen * vec3(0.05, 0.07, 0.10);
		depth = mix(depth, vec3(0.07, 0.085, 0.11) + eggCell * vec3(0.07, 0.085, 0.11), inEgg * 0.9);
		vec3 c = bg * exp(-max(depth, vec3(0.0)) * 1.35);
		c += tissue * 0.035 * (1.0 - inGut * 0.5);
		c -= (pharynxEdge * 0.95 + eggEdge * 0.8) * vec3(0.075, 0.08, 0.085);
		c += relief * 0.135 * (0.30 + 0.70 * av * av);
		c += annuli * 0.009 * (0.4 + 0.6 * av);
		c -= smoothstep(0.80, 1.0, av) * vec3(0.205, 0.200, 0.190);
		c += exp(-sq((av - 0.74) / 0.07)) * 0.060;
		c += spec * 0.17;
		// Light bent out of the body gathers just beyond its edge.
		float fringe = exp(-max(0.0, dist) / 1.1) * (1.0 - cover) * fade;
		col += (c * cover + vec3(1.0) * fringe * 0.11) * uLight.x;
		alpha -= (cover - max(cover, fringe * 0.09)) * uLight.x;
	}

	// --- Darkfield: only what scatters light is visible --------------------
	if (uLight.y > 0.0) {
		vec2 off = lean * pow(av, 2.2) * r * 0.7 * uScale;
		vec3 bg = texture(uScene, (gl_FragCoord.xy + vec2(-off.x, off.y)) / uView).rgb;
		vec3 cool = vec3(0.72, 0.86, 1.0);
		vec3 warm = vec3(1.0, 0.90, 0.74);
		vec3 c = bg * 0.6;
		c += cool * (0.085 + 0.05 * tissue) * (0.35 + 0.65 * h);
		c += cool * pow(av, 4.0) * 0.95 * (0.74 + 0.26 * relief);
		c += cool * exp(-sq((av - 0.80) / 0.06)) * 0.14;
		c += warm * inGut * h * (0.12 + 0.10 * g1 + granules * granules * 0.50);
		c -= inGut * (nucleus * 0.06 + gutLumen * 0.05);
		c += cool * inPharynx * (0.065 + 0.025 * stripe) + cool * pharynxEdge * 0.22 + cool * grinder * 0.42 + cool * lumen * inPharynx * 0.12;
		c = mix(c, cool * (0.09 + eggCell * 0.24), inEgg * 0.7) + cool * eggEdge * 0.34;
		c += annuli * 0.016 * av;
		c += spec * vec3(0.85, 0.95, 1.0) * 0.30;
		float glow = exp(-max(0.0, dist) / 1.0) * (1.0 - cover) * fade;
		col += (c * cover + cool * glow * 0.20) * uLight.y;
		alpha -= (cover - max(cover, glow * 0.1)) * uLight.y;
	}

	// --- Fluorescence: the body goes dark and the nerves light up ----------
	if (uLight.z > 0.0) {
		vec3 bg = texture(uScene, gl_FragCoord.xy / uView).rgb;
		vec3 c = bg * 0.7;
		c += vec3(0.014, 0.050, 0.056) * (0.5 + 0.5 * h);
		c += vec3(0.06, 0.21, 0.22) * pow(av, 5.0) * 0.80;
		c += vec3(0.03, 0.09, 0.13) * inGut * h * (0.10 + granules * granules * 0.85);
		c += vec3(0.02, 0.07, 0.08) * (inPharynx * 0.30 + pharynxEdge * 0.55 + eggEdge * 0.5);

		vec4 cord = texture(uCord, vec2(s, 0.5));
		vec3 nerve = vec3(0.35, 0.92, 0.74);
		float w = 0.34 + px * 0.35;
		float cordSpan = smoothstep(0.145, 0.17, s) * (1.0 - smoothstep(0.94, 0.97, s));
		float ventral = exp(-sq((vLat - 0.80 * r) / w)) * cordSpan;
		float dorsal = exp(-sq((vLat + 0.84 * r) / w)) * cordSpan;
		c += nerve * ventral * (0.26 + cord.r * 1.05);
		c += nerve * dorsal * (0.16 + cord.g * 0.90);
		// The nerve ring, and dendrites reaching forward to the lips.
		float ringX = 29.8 + 1.1 * (1.0 - v * v);
		float ring = exp(-sq((p.x - ringX) / (0.95 + px * 0.4))) * smoothstep(0.86, 0.6, av);
		c += nerve * ring * (0.16 + cord.b * 0.40) * (0.75 + 0.25 * sin(vLat * 3.0));
		float reach = smoothstep(2.0, 7.0, p.x) * (1.0 - smoothstep(26.0, 30.0, p.x));
		float fan = 0.0;
		for (int i = 0; i < 3; i++) {
			float lane = (0.26 + 0.22 * float(i)) * r * smoothstep(-6.0, 22.0, p.x);
			fan += exp(-sq((abs(vLat) - lane) / (0.20 + px * 0.35)));
		}
		c += nerve * fan * reach * (0.055 + cord.b * 0.16);
		// Commissures crossing between the cords.
		float cx = abs(fract(p.x / 11.5) - 0.5) * 11.5;
		float cross_ = exp(-sq(cx / (0.22 + px * 0.35))) * smoothstep(48.0, 56.0, p.x) * (1.0 - smoothstep(168.0, 178.0, p.x));
		c += nerve * cross_ * smoothstep(0.86, 0.80, av) * 0.045;

		float glow = exp(-max(0.0, dist) / 1.4) * (1.0 - cover) * fade;
		col += (c * cover + vec3(0.03, 0.10, 0.105) * glow) * uLight.z;
		alpha -= (cover - max(cover, glow * 0.02)) * uLight.z;
	}

	outColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`;

// ---------------------------------------------------------------------------
// Neurons

export const NEURON_VS = `
${COMMON}
layout(location = 0) in vec4 aPlace;  // x, y, activity, flags
layout(location = 1) in vec4 aTint;   // rgb, depth
uniform float uGlow;
out vec2 vP;
flat out vec4 vTint;
flat out vec2 vState;
flat out float vCore;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	float core = max(0.48 * uScale, 1.7);             // soma radius in pixels
	float size = core * 6.0 + 4.0;
	vP = corner * size;
	vCore = core * (0.85 + 0.3 * aTint.a);
	vTint = aTint;
	vState = aPlace.zw;
	vec2 clip = toClip(aPlace.xy);
	gl_Position = vec4(clip + corner * size * 2.0 / uView * vec2(1.0, -1.0), 0.0, 1.0);
}
`;

export const NEURON_FS = `
float sq(float x) { return x * x; }
uniform float uAmount;
in vec2 vP;
flat in vec4 vTint;
flat in vec2 vState;
flat in float vCore;
out vec4 outColor;
void main() {
	float d = length(vP);
	float a = vState.x;
	if (vState.y > 0.5) {
		// Silenced: an empty outline.
		float ring = exp(-sq((d - vCore * 1.2) / 0.8));
		outColor = vec4(vec3(0.5, 0.52, 0.54) * ring * 0.55 * uAmount, 0.0);
		return;
	}
	float core = 1.0 - smoothstep(vCore - 0.8, vCore + 0.8, d);
	float halo = exp(-d * d / (vCore * vCore * 5.5));
	vec3 hot = mix(vTint.rgb, vec3(1.0), 0.45 * a);
	vec3 c = hot * core * (0.34 + 1.05 * a) + vTint.rgb * halo * (0.03 + 0.34 * a);
	outColor = vec4(c * (0.72 + 0.28 * vTint.a) * uAmount, 0.0);
}
`;

// ---------------------------------------------------------------------------
// Blur chain, used for both bloom and glass

export const DOWN_FS = `
uniform sampler2D uTex;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
	vec3 c = texture(uTex, vUv).rgb * 4.0;
	c += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(1.0, 1.0)).rgb;
	outColor = vec4(c / 8.0, 1.0);
}
`;

export const UP_FS = `
uniform sampler2D uTex;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
	vec3 c = texture(uTex, vUv + uTexel * vec2(-2.0, 0.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(2.0, 0.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(0.0, -2.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(0.0, 2.0)).rgb;
	c += texture(uTex, vUv + uTexel * vec2(-1.0, 1.0)).rgb * 2.0;
	c += texture(uTex, vUv + uTexel * vec2(1.0, 1.0)).rgb * 2.0;
	c += texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 2.0;
	c += texture(uTex, vUv + uTexel * vec2(1.0, -1.0)).rgb * 2.0;
	outColor = vec4(c / 12.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// Final composite: bloom, glass, grain

export const MAX_GLASS = 10;

export const COMPOSITE_FS = `
uniform sampler2D uScene;
uniform sampler2D uSoft;     // lightly blurred
uniform sampler2D uHeavy;    // heavily blurred
uniform sampler2D uNoise;
uniform vec2 uView;
uniform float uDpr;
uniform vec3 uLight;
uniform float uBloom;
uniform float uDim;          // scrim behind sheets
uniform float uFade;         // curtain at launch
uniform float uSolid;        // reduced transparency
uniform int uCount;
uniform vec4 uRect[${MAX_GLASS}];   // center x, center y, half w, half h (px, y down)
uniform vec4 uLook[${MAX_GLASS}];   // radius, frost, presence, above scrim
in vec2 vUv;
out vec4 outColor;

float rect(vec2 p, vec4 b, float r) {
	vec2 q = abs(p - b.xy) - b.zw + r;
	return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 scene(vec2 uv) {
	vec3 c = texture(uScene, uv).rgb;
	if (uBloom > 0.001) c += (texture(uSoft, uv).rgb * 0.55 + texture(uHeavy, uv).rgb * 0.75) * uBloom;
	// A soft shoulder, so overlapping light keeps its color.
	float peak = max(c.r, max(c.g, c.b));
	float shoulder = 0.75 + (1.0 - exp(-(peak - 0.75) / 0.5)) * 0.25;
	if (peak > 0.75) c *= mix(1.0, shoulder / peak, 1.0 - uLight.x);
	return c;
}

void main() {
	vec2 frag = vec2(gl_FragCoord.x, uView.y - gl_FragCoord.y);
	vec3 col = scene(vUv);
	float dark = 1.0 - uLight.x;

	vec3 scrim = mix(vec3(0.0), vec3(0.02), uLight.x);
	col = mix(col, scrim, uDim * mix(0.5, 0.18, uLight.x));

	for (int i = 0; i < uCount; i++) {
		vec4 b = uRect[i];
		float radius = min(uLook[i].x, min(b.z, b.w));
		float frost = uLook[i].y;
		float presence = uLook[i].z;
		float d = rect(frag, b, radius);
		float reach = (26.0 + 30.0 * frost) * uDpr;
		if (d > reach) continue;

		// Shadow falls outside, slightly below.
		float ds = rect(frag - vec2(0.0, (3.0 + 5.0 * frost) * uDpr), b, radius);
		float shadow = exp(-max(0.0, ds) / ((8.0 + 12.0 * frost) * uDpr)) * smoothstep(-0.5, 0.5, d / uDpr) * smoothstep(reach, reach * 0.35, d);
		col *= 1.0 - shadow * presence * mix(0.34, 0.115, uLight.x);

		float cover = 1.0 - smoothstep(-0.6, 0.6, d);
		if (cover <= 0.0) continue;

		// Near its edge the glass curves away and bends what is behind it.
		float e = 0.75;
		vec2 grad = vec2(rect(frag + vec2(e, 0.0), b, radius) - rect(frag - vec2(e, 0.0), b, radius),
			rect(frag + vec2(0.0, e), b, radius) - rect(frag - vec2(0.0, e), b, radius));
		grad = length(grad) > 1e-4 ? normalize(grad) : vec2(0.0);
		float bezel = min(min(b.z, b.w), (15.0 + 5.0 * frost) * uDpr);
		float k = clamp(1.0 + d / bezel, 0.0, 1.0);          // 0 inside, 1 at the edge
		float bend = 1.0 - sqrt(max(0.0, 1.0 - k * k));
		vec2 off = -grad * bend * bezel * 1.35;
		vec2 uv = (frag + off) / uView;
		uv.y = 1.0 - uv.y;
		vec3 clear = scene(uv);
		vec3 soft = texture(uSoft, uv).rgb;
		vec3 heavy = texture(uHeavy, uv).rgb;
		vec3 back = mix(mix(clear, soft, 0.82), heavy, frost);
		back = mix(back, mix(vec3(0.0), vec3(0.02), uLight.x), uDim * mix(0.5, 0.18, uLight.x) * (1.0 - uLook[i].w));
		float lum = dot(back, vec3(0.2126, 0.7152, 0.0722));
		back = mix(vec3(lum), back, 1.35);

		vec3 tint = mix(vec3(0.125, 0.130, 0.140), vec3(0.985, 0.988, 0.992), uLight.x);
		float opacity = mix(mix(0.42, 0.80, frost), mix(0.46, 0.80, frost), uLight.x);
		opacity = mix(opacity, 1.0, uSolid);
		vec3 glass = mix(back, tint, opacity);

		// A bright rim where the edge catches light from the upper left.
		float edge = smoothstep(-1.6 * uDpr, -0.2 * uDpr, d);
		float facing = dot(grad, normalize(vec2(-0.55, -0.85)));
		float rimLight = pow(abs(facing), 1.6) * (facing > 0.0 ? 1.0 : 0.62);
		float rimMax = mix(0.36, 0.85, uLight.x);
		glass = mix(glass, vec3(1.0), edge * (0.10 + 0.90 * rimLight) * rimMax);
		// A soft inner glow following the curve of the bezel.
		glass += bend * bend * mix(0.045, 0.02, uLight.x) * (0.6 + 0.4 * facing);
		// And a hairline of shade so the edge holds on a bright field.
		float line = smoothstep(-0.2 * uDpr, 0.5 * uDpr, d) * uLight.x;
		glass = mix(glass, vec3(0.55, 0.57, 0.60), line * 0.18);

		col = mix(col, glass, cover * presence);
	}

	col = mix(col, mix(vec3(0.0), vec3(0.93), uLight.x), uFade);

	// Dither, so wide gradients never band.
	vec2 rnd = texelFetch(uNoise, ivec2(gl_FragCoord.xy) & 255, 0).ba;
	col += (rnd.x + rnd.y - 1.0) / 255.0;
	outColor = vec4(col, 1.0);
}
`;
