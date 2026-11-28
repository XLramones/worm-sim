<img src="icons/sketch-192.png" width="96" height="96" alt="">

# Elegans

The tiny worm C. elegans is one of the simplest multicellular organisms, and the first animal to have its nervous system mapped in full. Elegans runs that map in your browser and lets you watch it think.

After viewing a [video](https://www.youtube.com/watch?v=YWQnzylhgHc) of a connectome being used to simulate a worm brain and control a GoPiGo robot, I wanted to see if something similar could be done in the browser.

## Usage

Head on over to [xlramones.github.io/worm-sim/](https://xlramones.github.io/worm-sim/).

Elegans is drawn as a set designer's sketch of a theatre whose 300 performers are the worm's neurons. Every figure is a neuron. A neuron firing at its usual pace holds its arms a little out; when it fires faster than usual, its arms go up and a red spark strikes at its head. The drawing is quiet at rest, so a touch or a scent shows as a burst of raised arms across the theatre.

* **The house.** The facade is the worm's own head, seen nose-on. Its eyes are the amphids, where twelve chemosensory neurons stand on each balcony. The mouth is the three-armed opening of the pharynx. The catwalk is the nerve ring, where the interneurons stand. The lips' sensory neurons fill a gallery across the brow and the head's motor neurons two balconies on the cheeks. The motor neurons of the ventral cord stand in two colonnades, one niche for each stretch of the body, each with its own beam of red light that comes up as it fires: backward on the left, forward on the right. The body and tail stand in four groups at the front.
* **Feed it.** Click the stage to put down a pad of bacteria. The worm follows the scent and stops to eat.
* **Touch it.** Click the worm. It backs away from a touch in front and hurries from one behind.
* **Meet a neuron.** Click a figure. A cyan compass circle marks it, lines run to everything it connects to, a dashed line shows where it sits in the worm, and a note in the margin says what it does and how often it is firing.
* **Make it fire, or erase it.** Hold a figure (or *Hold to stimulate*) to drive it. *Erase* silences it, and the worm loses whatever that neuron did for it.
* **Labels.** The drawing comes unlabeled. *Labels* writes in what each part of the theatre is, how to use it, and what the rule means.
* **Read the rule.** The bottom red rule is ticked like a seismograph by the command neurons deciding which way to crawl: up for forward, down for backward.

Keys: <kbd>Space</kbd> pauses, <kbd>[</kbd> <kbd>]</kbd> change speed, <kbd>F</kbd> drops food, <kbd>T</kbd> touches the nose, <kbd>←</kbd> <kbd>→</kbd> walk through the neurons, <kbd>S</kbd> stimulates the chosen one while held, <kbd>E</kbd> erases it, <kbd>L</kbd> shows or hides the labels, <kbd>?</kbd> opens the notes.

**On a phone.** Point the camera at [the QR code](media/elegans-qr.jpg), or open the link. Rest a finger on the theatre and a loupe shows which figure is under it: slide to the one you want and lift to meet it, or keep resting until the red arc closes and it fires. The written controls are larger, and nothing sits under the notch or the home bar. Held upright, the sheet lies on its side; turn the phone to stand it up. *Share → Add to Home Screen* keeps it as an app that opens full screen and works offline.

The earlier microscope interface, with brightfield, darkfield and fluorescence views, is still there at [microscope.html](microscope.html).

## Running it locally

There is no build step and nothing to install. Any web server will do:

```sh
python3 -m http.server
```

Then open [localhost:8000](http://localhost:8000). Opening `index.html` directly won't work, because browsers only load modules over HTTP.

## How It Works

### The brain

`js/sim/brain.js` runs 300 neurons and 3,689 connections, sixty times a second. Each cell sums what arrives at its synapses, leaks 15% of it every tick, and fires when the total passes a threshold. (The animal has 302 neurons. The two CAN cells have no mapped synapses.)

Hunger neurons are always stimulated. Scent, food, touch and the wall of the dish each stimulate the sensory neurons known to detect them. What happens next comes from the wiring.

The map records how strongly neurons are connected, but mostly not whether a connection excites or inhibits. Two sets of well established signs are added: for the touch circuit (Chalfie et al., 1985), and between the forward and backward command neurons, which inhibit each other (Roberts et al., 2016).

### Decisions

The worm compares the activity of its backward command neurons (AVA, AVD, AVE) with its forward ones (AVB, PVC). A strong lean one way makes it back up. A strong lean the other way makes it hurry. A reversal ends in a sharp turn, so the worm leaves in a new direction.

Because the decision is read from the network, silencing a neuron has consequences. Silence the backward command neurons and the worm can no longer back away. Silence the touch cells and it stops noticing. Silence the neurons that taste and smell and it can't find food.

### Movement

`js/sim/body.js` models the body as a chain that can bend but not stretch. A traveling wave of bending runs from head to tail, fed into the motor neurons along the ventral cord and from there, through the connectome, to the muscles. Silence some of those motor neurons and that stretch of the body goes limp.

Forward motion comes from the agar. A worm slides lengthwise far more easily than sideways, so a wave moving backward along the body pushes it forward along its own track. There is no inertia at this scale, so each step solves for the one motion that leaves the net force and torque at zero. Running the wave the other way makes the worm crawl backward.

The rhythm of the wave and the steering toward food are modeled on studies of real worms rather than produced by the network.

### Drawing

`js/sketch` draws the sheet on a canvas with no dependencies. Every line goes down the way a pencil would put it: wandering slightly, overshooting its corners, gone over twice, and then broken up by the tooth of the paper. The lettering is a single-stroke architect's alphabet drawn stroke by stroke, so notes can be written onto the sheet as you watch. The stage is a real perspective view of the dish that follows the worm, and the worm is drawn as a tube with cross-contour shading. The sheet draws itself when it opens.

`js/sketch/pulse.js` decides what firing looks like. Each neuron keeps two running rates, one over the last tenth of a second and one over the last few seconds, and only firing above its usual rate raises the arms. Without that, the motor neurons that fire steadily all the time would keep the whole theatre lit.

`js/render` holds the WebGL microscope used by `microscope.html`.

## License

This project is licensed under the MIT License - see the license.md file for details.

## Acknowledgments
Huge thanks to:
* Timothy Busbice, Gabriel Garrett, Geoffrey Churchill, and all other contributors to the [GoPiGo Connectome](https://github.com/Connectome/GoPiGo).
* [Zach Rispoli](https://github.com/zrispo), for porting the connectome to JavaScript.
* [ARTsinn](http://jsfiddle.net/user/ARTsinn/fiddles/), for their awesome canvas worm demo, which served as inspiration for this project.
* [WormAtlas](https://www.wormatlas.org), the reference for the worm's anatomy. Neuron positions here are approximate and the descriptions are short summaries.
