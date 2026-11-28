/**
 * A field guide to the neurons in the connectome: what kind of cell each one
 * is, roughly where its body sits, and what it is known to do.
 *
 * Positions run from 0 at the nose to 1 at the tail tip, and from -1 on the
 * dorsal side to +1 on the ventral side. They place each cell in its ganglion
 * and are close enough to draw, not to measure from.
 */

export const TYPES = {
	sensory: 'Sensory',
	inter: 'Interneuron',
	motor: 'Motor',
};

// class: [type, position, dorsoventral, what it does]
const CLASSES = {
	// Lips and anterior ganglion
	IL1: ['sensory', 0.058, 0, 'Feels touch at the lips and helps pull the head away.'],
	IL2: ['sensory', 0.066, 0, 'Tastes the world at the lips.'],
	OLL: ['sensory', 0.078, 0.05, 'Touch receptor on the sides of the mouth.'],
	OLQ: ['sensory', 0.082, 0, 'Touch receptor at the four corners of the mouth. Guides foraging.'],
	URA: ['motor', 0.09, 0, 'Drives the muscles at the very front of the head.'],
	URB: ['inter', 0.093, 0.1, 'Links sensory cells in the lips to the nerve ring.'],
	URY: ['sensory', 0.097, 0, 'Sensory cell with an ending spread beneath the skin of the head.'],
	BAG: ['sensory', 0.096, 0.15, 'Senses carbon dioxide and falling oxygen.'],
	CEP: ['sensory', 0.104, 0, 'Feels the texture of bacteria and releases dopamine to slow down on food.'],
	RIP: ['inter', 0.104, 0.1, 'The only bridge between the body’s nervous system and the pharynx.'],
	RME: ['motor', 0.112, 0, 'Keeps the head from swinging too far while it searches.'],

	// Pharynx
	I1: ['inter', 0.1, 0, 'Pharyngeal. Passes signals from the body to the pumping circuit.'],
	I2: ['sensory', 0.106, 0, 'Pharyngeal. Detects light and peroxide, and interrupts feeding.'],
	I3: ['inter', 0.096, -0.1, 'Pharyngeal interneuron at the front of the first bulb.'],
	I4: ['inter', 0.166, -0.1, 'Pharyngeal interneuron. Its role is still unclear.'],
	I5: ['inter', 0.173, 0.1, 'Pharyngeal. Helps time the swallowing of food.'],
	I6: ['inter', 0.168, -0.2, 'Pharyngeal interneuron in the terminal bulb.'],
	M1: ['motor', 0.171, -0.15, 'Pharyngeal motor neuron. Can trigger spitting.'],
	M2: ['motor', 0.165, 0, 'Pharyngeal motor neuron in the isthmus.'],
	M3: ['motor', 0.11, 0, 'Ends each pump of the pharynx so the next can begin.'],
	M4: ['motor', 0.16, -0.1, 'Moves food down the isthmus. Without it the animal starves.'],
	M5: ['motor', 0.176, 0, 'Pharyngeal motor neuron beside the grinder.'],
	MC: ['motor', 0.104, 0, 'Pacemaker for feeding. Sets how fast the pharynx pumps.'],
	MI: ['motor', 0.098, -0.15, 'Pharyngeal motor neuron at the front of the first bulb.'],
	NSM: ['motor', 0.112, 0, 'Releases serotonin when food arrives.'],

	// Dorsal and lateral ganglia
	RMD: ['motor', 0.13, 0, 'Swings the head from side to side.'],
	URX: ['sensory', 0.12, -0.5, 'Senses rising oxygen.'],
	ALA: ['inter', 0.15, -0.75, 'Puts the animal to sleep after stress.'],
	RID: ['inter', 0.158, -0.75, 'Sustains forward crawling.'],
	ADA: ['inter', 0.178, 0.1, 'Links lateral sensory cells to the command neurons.'],
	ADE: ['sensory', 0.192, 0, 'Feels the texture of food and releases dopamine.'],
	ADF: ['sensory', 0.14, 0.05, 'Tastes salts and releases serotonin.'],
	ADL: ['sensory', 0.134, -0.2, 'Smells pheromones and repellents.'],
	AFD: ['sensory', 0.14, -0.3, 'Thermometer. Detects changes of less than a tenth of a degree.'],
	AIB: ['inter', 0.163, 0.25, 'Encourages turning and reversing when things get worse.'],
	AIN: ['inter', 0.16, 0.3, 'Ring interneuron. Its role is still unclear.'],
	AIZ: ['inter', 0.17, 0.2, 'Encourages turns. Balances AIY when steering by temperature.'],
	ASE: ['sensory', 0.147, 0.1, 'Tastes salt. Left and right respond to opposite changes.'],
	ASG: ['sensory', 0.148, 0.25, 'Tastes chemicals. Backs up ASE.'],
	ASH: ['sensory', 0.143, -0.05, 'Pain. Responds to nose touch, high salt and toxins.'],
	ASI: ['sensory', 0.15, 0.3, 'Senses food and crowding. Shapes growth and lifespan.'],
	ASJ: ['sensory', 0.156, 0.35, 'Senses light and pheromone.'],
	ASK: ['sensory', 0.138, -0.35, 'Senses pheromone and the amino acid lysine.'],
	AUA: ['inter', 0.157, 0.3, 'Carries oxygen signals toward the command neurons.'],
	AVA: ['inter', 0.146, -0.15, 'Command neuron. Drives backward crawling.'],
	AVB: ['inter', 0.152, 0.1, 'Command neuron. Drives forward crawling.'],
	AVD: ['inter', 0.158, 0, 'Command neuron. Starts a reversal after touch.'],
	AVE: ['inter', 0.14, 0.15, 'Command neuron. Helps drive backward crawling.'],
	AVH: ['inter', 0.15, -0.2, 'Ring interneuron connecting to the tail.'],
	AVJ: ['inter', 0.152, -0.3, 'Ring interneuron connecting to the tail.'],
	AWA: ['sensory', 0.146, 0.2, 'Smells food. Drawn to the buttery scent of diacetyl.'],
	AWB: ['sensory', 0.14, -0.15, 'Smells danger and steers away from it.'],
	AWC: ['sensory', 0.151, 0.2, 'Smells food, and responds when the scent fades.'],
	FLP: ['sensory', 0.178, -0.1, 'Feels harsh touch to the head.'],
	RIA: ['inter', 0.154, 0.05, 'Tracks head position and steers toward odors.'],
	RIB: ['inter', 0.148, 0.3, 'Promotes forward crawling and speed.'],
	RIC: ['inter', 0.163, 0, 'Releases octopamine, the hunger signal.'],
	RIM: ['inter', 0.152, 0.3, 'Releases tyramine. Coordinates the escape response.'],
	RIV: ['motor', 0.14, 0.4, 'Bends the head ventrally to begin a sharp turn.'],
	RMG: ['inter', 0.188, 0.2, 'Hub of a social network of sensory cells. Shapes aggregation.'],
	SAA: ['inter', 0.15, 0.4, 'Senses head bending and feeds it back to the ring.'],
	SIB: ['inter', 0.16, 0.35, 'Tunes head bending and forward speed.'],

	// Ventral ganglion
	AIA: ['inter', 0.17, 0.5, 'Integrates smells and tastes. Suppresses turning.'],
	AIM: ['inter', 0.176, 0.52, 'Takes up serotonin released by other cells.'],
	AIY: ['inter', 0.174, 0.45, 'Keeps the animal on course. Central to learning.'],
	RIH: ['inter', 0.15, 0.6, 'Releases serotonin into the nerve ring.'],
	RIR: ['inter', 0.17, 0.6, 'Ring interneuron on the midline.'],
	RIS: ['inter', 0.176, 0.55, 'Switches on sleep and pauses movement.'],
	RMF: ['motor', 0.16, 0.45, 'Ring motor neuron for the head.'],
	RMH: ['motor', 0.163, 0.5, 'Ring motor neuron for the head.'],
	SIA: ['inter', 0.17, 0.4, 'Ring interneuron with fibers along the body.'],
	SMB: ['motor', 0.163, 0.35, 'Sets the size of each head bend.'],
	SMD: ['motor', 0.146, 0.4, 'Bends the head and steers sharp turns.'],

	// Retrovesicular ganglion
	AVF: ['inter', 0.2, 0.68, 'Helps coordinate egg laying with movement.'],
	AVG: ['inter', 0.205, 0.72, 'Pioneers the ventral nerve cord during development.'],
	AVK: ['inter', 0.192, 0.6, 'Releases peptides that temper movement on food.'],
	AVL: ['motor', 0.2, 0.62, 'Drives defecation and pauses forward movement.'],
	RIF: ['inter', 0.198, 0.6, 'Relays signals between the ring and the ventral cord.'],
	RIG: ['inter', 0.192, 0.66, 'Ring interneuron at the front of the ventral cord.'],
	SAB: ['motor', 0.205, 0.6, 'Innervates the muscles at the tip of the head.'],

	// Body
	AQR: ['sensory', 0.215, 0.2, 'Samples oxygen in the body fluid.'],
	BDU: ['inter', 0.28, 0.1, 'Runs beside the touch neurons along the body.'],
	SDQ: ['inter', 0.4, -0.1, 'Responds to oxygen and stress.'],
	AVM: ['sensory', 0.33, 0.45, 'Gentle touch to the front half of the body.'],
	ALM: ['sensory', 0.37, -0.25, 'Gentle touch to the front half of the body.'],
	HSN: ['motor', 0.555, 0.35, 'Releases serotonin to lay eggs.'],
	PVD: ['sensory', 0.635, -0.1, 'Branches like a menorah across the body. Feels harsh touch and cold.'],
	PVM: ['sensory', 0.665, 0.45, 'A touch-cell relative. Present, but barely responds.'],
	PDE: ['sensory', 0.69, -0.35, 'Feels the texture of food and releases dopamine.'],

	// Ventral cord motor neurons, numbered head to tail
	AS: ['motor', [0.205, 0.885], 0.8, 'Excites dorsal muscle while crawling in either direction.'],
	DA: ['motor', [0.21, 0.925], 0.78, 'Excites dorsal muscle to crawl backward.'],
	DB: ['motor', [0.2, 0.8], 0.8, 'Excites dorsal muscle to crawl forward, and feels the body bend.'],
	DD: ['motor', [0.215, 0.91], 0.84, 'Relaxes dorsal muscle while the other side contracts.'],
	VA: ['motor', [0.212, 0.925], 0.76, 'Excites ventral muscle to crawl backward.'],
	VB: ['motor', [0.2, 0.82], 0.82, 'Excites ventral muscle to crawl forward, and feels the body bend.'],
	VC: ['motor', [0.42, 0.62], 0.74, 'Innervates the vulva. Helps time egg laying.'],
	VD: ['motor', [0.205, 0.93], 0.86, 'Relaxes ventral muscle while the other side contracts.'],

	// Tail
	PVP: ['inter', 0.915, 0.65, 'Tail interneuron with fibers to the head.'],
	PVT: ['inter', 0.92, 0.7, 'Holds the ventral cord in place along the midline.'],
	PDA: ['motor', 0.928, 0.6, 'Motor neuron for dorsal tail muscle.'],
	PDB: ['motor', 0.932, 0.65, 'Biases which way a sharp turn goes.'],
	DVA: ['inter', 0.945, -0.4, 'Feels the body stretch and adjusts each bend.'],
	DVB: ['motor', 0.95, -0.35, 'Drives the final step of defecation.'],
	DVC: ['inter', 0.955, -0.3, 'Senses stretch. Promotes backward movement.'],
	ALN: ['sensory', 0.955, -0.1, 'Senses oxygen in the tail.'],
	LUA: ['inter', 0.946, 0.2, 'Connects the rear touch cells to the command neurons.'],
	PHA: ['sensory', 0.95, 0.25, 'Smells repellents at the tail.'],
	PHB: ['sensory', 0.956, 0.15, 'Smells repellents at the tail.'],
	PHC: ['sensory', 0.962, 0.05, 'Feels heat and harsh touch at the tail.'],
	PLM: ['sensory', 0.958, 0.1, 'Gentle touch to the rear half of the body.'],
	PLN: ['sensory', 0.962, -0.05, 'Senses oxygen in the tail.'],
	PQR: ['sensory', 0.95, -0.15, 'Samples oxygen in the body fluid near the tail.'],
	PVC: ['inter', 0.95, 0.3, 'Command neuron. Drives forward crawling after rear touch.'],
	PVN: ['inter', 0.956, 0.3, 'Tail interneuron reaching into the ventral cord.'],
	PVQ: ['inter', 0.948, 0.35, 'Tail interneuron with fibers to the nerve ring.'],
	PVR: ['inter', 0.956, 0.2, 'Relays touch between the tail and the head.'],
	PVW: ['inter', 0.962, 0.2, 'Tail interneuron. Its role is still unclear.'],
};

/** How many cells each numbered class has. */
const NUMBERED = { AS: 11, DA: 9, DB: 7, DD: 6, VA: 12, VB: 11, VC: 6, VD: 13 };

const SUFFIX = /^(D|V)?(L|R)?$/;

function classOf(name) {
	for (let n = name.length; n > 0; n--) {
		const key = name.slice(0, n);
		if (!(key in CLASSES)) continue;
		const rest = name.slice(n);
		if (key in NUMBERED ? /^\d+$/.test(rest) : SUFFIX.test(rest)) return key;
	}
	return null;
}

/** Everything the app knows about one neuron. */
export function describe(name) {
	const cls = classOf(name);
	if (!cls) return { name, cls: name, type: 'inter', s: 0.5, dv: 0, side: 0, blurb: '' };

	const [type, place, baseDv, blurb] = CLASSES[cls];
	const rest = name.slice(cls.length);

	if (cls in NUMBERED) {
		const n = Number(rest);
		const [from, to] = place;
		const s = from + ((to - from) * (n - 1)) / (NUMBERED[cls] - 1);
		return { name, cls, type, s, dv: baseDv, side: 0, blurb };
	}

	const [, quadrant, lr] = rest.match(SUFFIX);
	// The two SDQ cells sit at opposite ends of the body.
	const s = cls === 'SDQ' ? (lr === 'L' ? 0.67 : 0.31) : place;
	let dv = baseDv;
	if (quadrant === 'D') dv = Math.max(-0.75, baseDv - 0.5);
	if (quadrant === 'V') dv = Math.min(0.75, baseDv + 0.5);

	return {
		name,
		cls,
		type,
		s,
		dv,
		side: lr === 'L' ? -1 : lr === 'R' ? 1 : 0,
		blurb,
	};
}
