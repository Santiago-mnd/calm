// src/lib/audio/dsp.ts
const TAU = Math.PI * 2;
function clamp(value, min, max) {
	return value < min ? min : value > max ? max : value;
}
function unit(value, fallback) {
	return Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
}
function lerp(from, to, amount) {
	return from + (to - from) * amount;
}
function between(random, min, max) {
	return min + (max - min) * random();
}
function logBetween(random, min, max) {
	return min * Math.exp(Math.log(max / min) * random());
}
function spread(random, amount) {
	return (random() * 2 - 1) * amount;
}
function onePole(cutoffHz, sampleRate) {
	return 1 - Math.exp(-TAU * cutoffHz / sampleRate);
}
function lowpass(samples, cutoffHz, sampleRate) {
	const alpha = onePole(cutoffHz, sampleRate);
	let state = 0;
	for (let index = 0; index < samples.length; index += 1) {
		state += alpha * ((samples[index] ?? 0) - state);
		samples[index] = state;
	}
}
function peakOf(samples) {
	let peak = 0;
	for (let index = 0; index < samples.length; index += 1) {
		const value = Math.abs(samples[index] ?? 0);
		if (value > peak) peak = value;
	}
	return peak;
}
function rmsOf(channels) {
	let sum = 0;
	let count = 0;
	for (const channel of channels) {
		for (let index = 0; index < channel.length; index += 1) {
			const value = channel[index] ?? 0;
			sum += value * value;
		}
		count += channel.length;
	}
	return count === 0 ? 0 : Math.sqrt(sum / count);
}
function scaleChannels(channels, factor) {
	for (const channel of channels) for (let index = 0; index < channel.length; index += 1) channel[index] = (channel[index] ?? 0) * factor;
}
function normalizeChannels(channels, targetRms, ceiling) {
	const rms = rmsOf(channels);
	if (rms === 0) return;
	scaleChannels(channels, targetRms / rms);
	const peak = Math.max(...channels.map(peakOf));
	if (peak > ceiling) scaleChannels(channels, ceiling / peak);
}
function equalPowerPan(pan) {
	const angle = (clamp(pan, -1, 1) + 1) * Math.PI / 4;
	return [Math.cos(angle), Math.sin(angle)];
}
function makeSeamlessLoop(channels, crossfadeSamples) {
	const length = channels[0]?.length ?? 0;
	const fade = Math.max(0, Math.min(Math.floor(crossfadeSamples), Math.floor(length / 2)));
	const loopLength = length - fade;
	return channels.map((channel) => {
		const looped = channel.slice(0, loopLength);
		for (let index = 0; index < fade; index += 1) {
			const angle = Math.PI / 2 * (index / fade);
			looped[index] = (channel[loopLength + index] ?? 0) * Math.cos(angle) + (channel[index] ?? 0) * Math.sin(angle);
		}
		return looped;
	});
}
function createImpulseResponse(sampleRate, seconds, random) {
	const length = Math.max(1, Math.floor(sampleRate * seconds));
	const predelay = Math.floor(sampleRate * .006);
	const decay = 6.9 / (seconds * .85);
	return [0, 1].map(() => {
		const response = new Float32Array(length);
		let state = 0;
		for (let index = predelay; index < length; index += 1) {
			const time = index / sampleRate;
			const alpha = onePole(lerp(7e3, 1100, Math.min(1, time / seconds)), sampleRate);
			state += alpha * (random() * 2 - 1 - state);
			const onset = Math.min(1, (index - predelay) / (sampleRate * .004));
			response[index] = state * Math.exp(-decay * time) * onset;
		}
		return response;
	});
}
// src/lib/audio/voices.ts
const defaultVoiceLimits = {
	maxVoices: 5,
	minIntervalSeconds: .09,
	steal: "quietest"
};
function voiceLevel(voice, time) {
	return voice.peak * Math.exp(-Math.max(0, time - voice.startTime) / voice.decaySeconds);
}
function pick(voices, policy, time) {
	if (policy === "reject") return null;
	let chosen = null;
	for (const voice of voices) if (!chosen) chosen = voice;
	else if (policy === "oldest" ? voice.startTime < chosen.startTime : voiceLevel(voice, time) < voiceLevel(chosen, time)) chosen = voice;
	return chosen;
}
function createVoicePool(overrides = {}) {
	const limits = {
		...defaultVoiceLimits,
		...overrides
	};
	let active = [];
	let lastStart = Number.NEGATIVE_INFINITY;
	function prune(time) {
		active = active.filter((voice) => voice.endTime > time);
	}
	return {
		request(time) {
			prune(time);
			if (Math.abs(time - lastStart) < limits.minIntervalSeconds) return {
				play: false,
				reason: "interval"
			};
			let stolen = null;
			if (active.length >= limits.maxVoices) {
				stolen = pick(active, limits.steal, time);
				if (!stolen) return {
					play: false,
					reason: "full"
				};
				stolen.release(time);
				active = active.filter((voice) => voice !== stolen);
			}
			lastStart = time;
			return {
				play: true,
				stolen
			};
		},
		commit(voice) {
			active.push(voice);
		},
		clear(time) {
			for (const voice of active) voice.release(time);
			active = [];
		},
		count(time) {
			prune(time);
			return active.length;
		}
	};
}
// src/lib/audio/drops.ts
const dropTuning = {
	minHz: 650,
	maxHz: 2400,
	echoChance: .45,
	maxPitchRatio: 1.9,
	minDamping: 14,
	maxDamping: 130,
	taperSeconds: .012,
	minSeconds: .06,
	maxSeconds: .6,
	silenceFloor: .001,
	maxPan: .88,
	maxSampleRate: 32e3,
	maxLeadSeconds: 1.5,
	stealFadeSeconds: .03,
	busLevel: .9,
	reverbSeconds: 1.15,
	reverbSend: .2,
	reverbReturn: .9
};
function bubbleDamping(hz) {
	return .043 * hz + .0014 * hz ** 1.5;
}
function expectedPeak(intensity) {
	return .22 + .55 * unit(intensity, .5) ** .8;
}
function makeBubble(random, hz, delay, gain, speed) {
	return {
		hz,
		damping: clamp(bubbleDamping(hz) * between(random, .3, .9) * speed, dropTuning.minDamping, dropTuning.maxDamping * speed),
		rise: between(random, .08, .22),
		delay,
		gain
	};
}
function describeDrop(intensity, random) {
	const level = unit(intensity, .5);
	const size = clamp(.55 * level + .45 * random(), 0, 1);
	const hz = dropTuning.maxHz * (dropTuning.minHz / dropTuning.maxHz) ** size * (1 + spread(random, .07));
	const bubbles = [makeBubble(random, hz, 0, 1, 1)];
	if (random() < dropTuning.echoChance) bubbles.push(makeBubble(random, hz * between(random, 1.35, 2.3), between(random, .002, .018), between(random, .22, .5), between(random, 1.1, 1.8)));
	return {
		peak: expectedPeak(level) * between(random, .85, 1),
		bubbles,
		body: {
			hz: between(random, 130, 240),
			decay: between(random, .025, .05),
			gain: .5 * size * size * between(random, .4, 1)
		},
		click: {
			gain: between(random, .08, .2) * (.4 + .6 * level),
			decay: between(random, .0012, .003),
			cutoffHz: logBetween(random, 2500, 5e3)
		}
	};
}
function ramp(time, seconds) {
	const amount = Math.min(1, time / seconds);
	return amount * amount * (3 - 2 * amount);
}
function addBubble(out, bubble, sampleRate) {
	const start = Math.round(bubble.delay * sampleRate);
	const slope = bubble.rise * bubble.damping;
	const capTime = (dropTuning.maxPitchRatio - 1) / slope;
	const capPhase = bubble.hz * (capTime + .5 * slope * capTime * capTime);
	const capHz = bubble.hz * (1 + slope * capTime);
	const step = Math.exp(-bubble.damping / sampleRate);
	const end = Math.min(out.length, start + Math.ceil(Math.log(1 / dropTuning.silenceFloor) / bubble.damping * sampleRate));
	let envelope = 1;
	for (let index = start; index < end; index += 1) {
		const time = (index - start) / sampleRate;
		const cycles = time <= capTime ? bubble.hz * (time + .5 * slope * time * time) : capPhase + capHz * (time - capTime);
		out[index] = (out[index] ?? 0) + bubble.gain * envelope * ramp(time, 4e-4) * Math.sin(TAU * cycles);
		envelope *= step;
	}
}
function bodyRing(body) {
	return body.gain > dropTuning.silenceFloor ? body.decay * Math.log(body.gain / dropTuning.silenceFloor) : 0;
}
function addBody(out, body, sampleRate) {
	if (body.gain <= 0) return;
	const step = Math.exp(-1 / (body.decay * sampleRate));
	const end = Math.min(out.length, Math.ceil(bodyRing(body) * sampleRate));
	let envelope = 1;
	for (let index = 0; index < end; index += 1) {
		const time = index / sampleRate;
		out[index] = (out[index] ?? 0) + body.gain * envelope * ramp(time, .003) * Math.sin(TAU * body.hz * time);
		envelope *= step;
	}
}
function addClick(out, click, sampleRate, random) {
	const alpha = onePole(click.cutoffHz, sampleRate);
	const step = Math.exp(-1 / (click.decay * sampleRate));
	let envelope = 1;
	let state = 0;
	for (let index = 0; index < out.length; index += 1) {
		state += alpha * (random() * 2 - 1 - state);
		out[index] = (out[index] ?? 0) + click.gain * envelope * ramp(index / sampleRate, 4e-4) * state * 3;
		envelope *= step;
		if (envelope < .001) break;
	}
}
function dropDuration(params) {
	const ring = Math.log(1 / dropTuning.silenceFloor);
	const ends = params.bubbles.map((bubble) => bubble.delay + ring / bubble.damping);
	ends.push(bodyRing(params.body));
	return clamp(Math.max(...ends), dropTuning.minSeconds, dropTuning.maxSeconds);
}
function synthesizeDrop(params, sampleRate, random) {
	const durationSeconds = dropDuration(params);
	const out = new Float32Array(Math.ceil(durationSeconds * sampleRate));
	for (const bubble of params.bubbles) addBubble(out, bubble, sampleRate);
	addBody(out, params.body, sampleRate);
	addClick(out, params.click, sampleRate, random);
	let top = 0;
	for (let index = 0; index < out.length; index += 1) top = Math.max(top, Math.abs(out[index] ?? 0));
	const scale = top > 0 ? params.peak / top : 0;
	const taper = Math.min(out.length, Math.floor(dropTuning.taperSeconds * sampleRate));
	for (let index = 0; index < out.length; index += 1) {
		const fromEnd = out.length - 1 - index;
		const fade = fromEnd < taper ? .5 * (1 + Math.cos(Math.PI * (1 - fromEnd / taper))) : 1;
		out[index] = (out[index] ?? 0) * scale * fade;
	}
	const principal = params.bubbles[0];
	return {
		samples: out,
		peak: params.peak,
		decaySeconds: principal ? 1 / principal.damping : .02,
		durationSeconds
	};
}
function panFor(x) {
	return clamp((unit(x, .5) * 2 - 1) * dropTuning.maxPan, -1, 1);
}
function createReverb(context, output, random) {
	const response = createImpulseResponseBuffer(context, random);
	const send = context.createGain();
	send.gain.value = dropTuning.reverbSend;
	const convolver = context.createConvolver();
	convolver.buffer = response;
	const wet = context.createGain();
	wet.gain.value = dropTuning.reverbReturn;
	send.connect(convolver);
	convolver.connect(wet);
	wet.connect(output);
	return {
		send,
		nodes: [
			send,
			convolver,
			wet
		]
	};
}
function createImpulseResponseBuffer(context, random) {
	const channels = createImpulseResponse(context.sampleRate, dropTuning.reverbSeconds, random);
	const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, context.sampleRate);
	channels.forEach((channel, index) => buffer.getChannelData(index).set(channel));
	return buffer;
}
function createDropPlayer(options) {
	const { context, random, clock } = options;
	const voices = options.voices ?? createVoicePool();
	const bus = context.createGain();
	bus.gain.value = dropTuning.busLevel;
	bus.connect(options.output);
	const reverb = createReverb(context, options.output, random);
	bus.connect(reverb.send);
	function play(event) {
		const lead = Number.isFinite(event.timeMs) ? clamp((event.timeMs - clock()) / 1e3, 0, dropTuning.maxLeadSeconds) : 0;
		const when = context.currentTime + lead;
		if (!voices.request(when).play) return false;
		const params = describeDrop(event.intensity, random);
		const rate = Math.min(context.sampleRate, dropTuning.maxSampleRate);
		const sound = synthesizeDrop(params, rate, random);
		const buffer = context.createBuffer(1, sound.samples.length, rate);
		buffer.getChannelData(0).set(sound.samples);
		const source = context.createBufferSource();
		source.buffer = buffer;
		const gain = context.createGain();
		gain.gain.value = 1;
		const panner = typeof context.createStereoPanner === "function" ? context.createStereoPanner() : null;
		if (panner) panner.pan.value = panFor(event.x);
		source.connect(gain);
		if (panner) {
			gain.connect(panner);
			panner.connect(bus);
		} else gain.connect(bus);
		const voice = {
			startTime: when,
			endTime: when + sound.durationSeconds,
			peak: sound.peak,
			decaySeconds: sound.decaySeconds,
			release(time) {
				const at = Math.max(time, context.currentTime);
				gain.gain.cancelScheduledValues(at);
				gain.gain.setValueAtTime(1, at);
				gain.gain.linearRampToValueAtTime(0, at + dropTuning.stealFadeSeconds);
				try {
					source.stop(at + dropTuning.stealFadeSeconds + .01);
				} catch {
					return;
				}
			}
		};
		source.onended = () => {
			source.disconnect();
			gain.disconnect();
			panner?.disconnect();
		};
		source.start(when);
		voices.commit(voice);
		return true;
	}
	return {
		play,
		silence() {
			voices.clear(context.currentTime);
		},
		destroy() {
			voices.clear(context.currentTime);
			bus.disconnect();
			for (const node of reverb.nodes) node.disconnect();
		}
	};
}
// src/lib/audio/ambient.ts
const defaultRecordingUrls = ["/audio/ambient-trickle.m4a", "/audio/ambient-trickle.mp3"];
const ambientTuning = {
	bedSampleRate: 22050,
	loopSeconds: 16,
	crossfadeSeconds: 2.5,
	blendSeconds: 1.5,
	blendSteps: 32,
	recordingTimeoutMs: 1e4,
	targetRms: .03,
	ceiling: .8,
	murmurShare: .3,
	grainShare: .35,
	dropShare: .35,
	sliceSeconds: .5,
	grainsPerSlice: 160
};
function defaultYield() {
	if (typeof MessageChannel !== "function") return new Promise((resolve) => setTimeout(resolve, 0));
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		channel.port1.onmessage = () => {
			channel.port1.close();
			resolve();
		};
		channel.port2.postMessage(0);
	});
}
function smoothControl(random, length, sampleRate, seconds) {
	const points = Math.ceil(length / (sampleRate * seconds)) + 2;
	const values = Array.from({ length: points }, () => random());
	return (index) => {
		const position = index / (sampleRate * seconds);
		const base = Math.floor(position);
		const amount = (1 - Math.cos(Math.PI * (position - base))) / 2;
		const first = values[base] ?? 0;
		return first + ((values[base + 1] ?? first) - first) * amount;
	};
}
function addGrain(left, right, start, hz, damping, rise, amplitude, pan, sampleRate) {
	const length = Math.min(left.length - start, Math.ceil(5.5 / damping * sampleRate));
	const [panLeft, panRight] = equalPowerPan(pan);
	const slope = rise * damping;
	const step = Math.exp(-damping / sampleRate);
	let envelope = amplitude;
	for (let index = 0; index < length; index += 1) {
		const time = index / sampleRate;
		const value = envelope * Math.min(1, time / 6e-4) * Math.sin(TAU * hz * (time + .5 * slope * time * time));
		left[start + index] = (left[start + index] ?? 0) + value * panLeft;
		right[start + index] = (right[start + index] ?? 0) + value * panRight;
		envelope *= step;
	}
}
async function renderMurmur(total, sampleRate, random, yieldToMain) {
	const left = new Float32Array(total);
	const right = new Float32Array(total);
	const slow = smoothControl(random, total, sampleRate, 1.7);
	const swell = smoothControl(random, total, sampleRate, 5.3);
	const low = onePole(260, sampleRate);
	const high = onePole(1900, sampleRate);
	const slice = Math.floor(ambientTuning.sliceSeconds * sampleRate);
	for (const channel of [left, right]) {
		let floor = 0;
		let ceiling = 0;
		for (let index = 0; index < total; index += 1) {
			const noise = random() * 2 - 1;
			floor += low * (noise - floor);
			ceiling += high * (noise - ceiling);
			channel[index] = (ceiling - floor) * (.25 + .75 * slow(index)) * (.6 + .4 * swell(index));
			if (index % slice === slice - 1) await yieldToMain();
		}
	}
	return [left, right];
}
async function renderGrains(total, sampleRate, random, yieldToMain) {
	const left = new Float32Array(total);
	const right = new Float32Array(total);
	const rate = smoothControl(random, total, sampleRate, 4.1);
	let cursor = 0;
	let count = 0;
	while (cursor < total) {
		const perSecond = 16 + 70 * rate(cursor);
		cursor += Math.max(1, Math.floor(-Math.log(1 - random()) / perSecond * sampleRate));
		if (cursor >= total) break;
		const hz = logBetween(random, 700, 3600);
		addGrain(left, right, cursor, hz, bubbleDamping(hz) * between(random, .8, 1.5), between(random, .2, .45), .02 + .5 * random() ** 3, spread(random, .9), sampleRate);
		count += 1;
		if (count % ambientTuning.grainsPerSlice === 0) await yieldToMain();
	}
	return [left, right];
}
async function renderDistantDrops(total, sampleRate, random, yieldToMain) {
	const left = new Float32Array(total);
	const right = new Float32Array(total);
	let cursor = Math.floor(sampleRate * between(random, .3, 1.2));
	while (cursor < total) {
		const sound = synthesizeDrop(describeDrop(between(random, .05, .45), random), sampleRate, random);
		lowpass(sound.samples, between(random, 1600, 2600), sampleRate);
		const gain = between(random, .35, 1);
		const [panLeft, panRight] = equalPowerPan(spread(random, .85));
		const length = Math.min(sound.samples.length, total - cursor);
		for (let index = 0; index < length; index += 1) {
			const value = (sound.samples[index] ?? 0) * gain;
			left[cursor + index] = (left[cursor + index] ?? 0) + value * panLeft;
			right[cursor + index] = (right[cursor + index] ?? 0) + value * panRight;
		}
		cursor += Math.floor(sampleRate * between(random, 1.1, 3.8));
		await yieldToMain();
	}
	return [left, right];
}
function mixInto(target, layer, share) {
	const rms = rmsOf(layer);
	if (rms === 0) return;
	const factor = ambientTuning.targetRms * Math.sqrt(share) / rms;
	target.forEach((channel, index) => {
		const source = layer[index];
		if (!source) return;
		for (let sample = 0; sample < channel.length; sample += 1) channel[sample] = (channel[sample] ?? 0) + (source[sample] ?? 0) * factor;
	});
}
async function renderProceduralBed(random, yieldToMain = defaultYield, loopSeconds = ambientTuning.loopSeconds, crossfadeSeconds = ambientTuning.crossfadeSeconds, sampleRate = ambientTuning.bedSampleRate) {
	const total = Math.floor((loopSeconds + crossfadeSeconds) * sampleRate);
	const mix = [new Float32Array(total), new Float32Array(total)];
	mixInto(mix, await renderMurmur(total, sampleRate, random, yieldToMain), ambientTuning.murmurShare);
	mixInto(mix, await renderGrains(total, sampleRate, random, yieldToMain), ambientTuning.grainShare);
	mixInto(mix, await renderDistantDrops(total, sampleRate, random, yieldToMain), ambientTuning.dropShare);
	const looped = makeSeamlessLoop(mix, Math.floor(crossfadeSeconds * sampleRate));
	normalizeChannels(looped, ambientTuning.targetRms, ambientTuning.ceiling);
	return looped;
}
function toBuffer(context, channels, sampleRate) {
	const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, sampleRate);
	channels.forEach((channel, index) => buffer.getChannelData(index).set(channel));
	return buffer;
}
function stopQuietly(node) {
	try {
		node.stop();
	} catch {
		return;
	}
}
function decode(context, data) {
	return new Promise((resolve, reject) => {
		context.decodeAudioData(data, resolve, reject)?.catch?.(() => void 0);
	});
}
const layerCurves = {
	procedural: (position) => Math.cos(position * Math.PI / 2),
	recording: (position) => Math.sin(position * Math.PI / 2)
};
const positions = {
	procedural: 0,
	recording: 1
};
function createAmbient(deps) {
	const yieldToMain = deps.yieldToMain ?? defaultYield;
	const proceduralConfig = deps.config.procedural ?? {};
	const recordingConfig = deps.config.recording ?? {};
	const urls = recordingConfig.urls ?? defaultRecordingUrls;
	const blendSeconds = Math.max(0, deps.config.blendSeconds ?? ambientTuning.blendSeconds);
	const timeoutMs = deps.recordingTimeoutMs ?? ambientTuning.recordingTimeoutMs;
	const buffers = {
		procedural: null,
		recording: null
	};
	const layers = {
		procedural: null,
		recording: null
	};
	let context = null;
	let destination = null;
	let loading = null;
	let status = {
		selected: "procedural",
		playing: null,
		pending: false,
		failed: false
	};
	let selected = "procedural";
	let target = "procedural";
	let blend = {
		start: 0,
		duration: 0,
		from: 0,
		to: 0
	};
	let started = false;
	let sounding = false;
	let failed = false;
	let inFlight = false;
	let attempt = 0;
	let aborter = null;
	let timer = null;
	let destroyed = false;
	function refresh() {
		const playing = sounding && started ? target : null;
		const pending = selected === "recording" && inFlight;
		if (status.selected === selected && status.playing === playing && status.pending === pending && status.failed === failed) return;
		status = {
			selected,
			playing,
			pending,
			failed
		};
		deps.onChange?.();
	}
	function clearTimer() {
		if (timer !== null) clearTimeout(timer);
		timer = null;
	}
	function positionAt(time) {
		if (blend.duration <= 0) return blend.to;
		const progress = clamp((time - blend.start) / blend.duration, 0, 1);
		return blend.from + (blend.to - blend.from) * progress;
	}
	function createLayer(kind, current, output, level) {
		const buffer = buffers[kind];
		if (!buffer) return null;
		const gain = current.createGain();
		gain.gain.value = level;
		const source = current.createBufferSource();
		source.buffer = buffer;
		source.loop = true;
		source.connect(gain);
		gain.connect(output);
		source.start();
		const layer = {
			source,
			gain
		};
		layers[kind] = layer;
		return layer;
	}
	function shapeGain(param, kind, from, to, now, duration) {
		const curve = layerCurves[kind];
		param.cancelScheduledValues(now);
		param.setValueAtTime(curve(from), now);
		if (duration <= 0) {
			param.setValueAtTime(curve(to), now);
			return;
		}
		const steps = Math.max(4, Math.ceil(ambientTuning.blendSteps * Math.abs(to - from)));
		for (let step = 1; step <= steps; step += 1) {
			const amount = step / steps;
			param.linearRampToValueAtTime(curve(from + (to - from) * amount), now + duration * amount);
		}
	}
	function blendTo(kind) {
		if (!context || !destination) return;
		const now = context.currentTime;
		const from = positionAt(now);
		const to = positions[kind];
		const duration = blendSeconds * Math.abs(to - from);
		const incoming = layers[kind] ?? createLayer(kind, context, destination, layerCurves[kind](from));
		const outgoingKind = kind === "recording" ? "procedural" : "recording";
		const outgoing = layers[outgoingKind];
		if (!incoming) return;
		shapeGain(incoming.gain.gain, kind, from, to, now, duration);
		if (outgoing) shapeGain(outgoing.gain.gain, outgoingKind, from, to, now, duration);
		blend = {
			start: now,
			duration,
			from,
			to
		};
		target = kind;
	}
	function retarget() {
		if (!started || !sounding) return;
		const desired = selected === "recording" && buffers.recording ? "recording" : "procedural";
		if (desired !== target) blendTo(desired);
	}
	async function loadRecording(current, signal) {
		const request = deps.fetch ?? (typeof fetch === "function" ? fetch.bind(globalThis) : null);
		if (!request) return null;
		for (const url of urls) {
			if (signal?.aborted) return null;
			try {
				const response = await request(url, signal ? { signal } : {});
				if (!response.ok) continue;
				const decoded = await decode(current, await response.arrayBuffer());
				const looped = makeSeamlessLoop(Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index).slice()), Math.floor((recordingConfig.crossfadeSeconds ?? ambientTuning.crossfadeSeconds) * decoded.sampleRate));
				normalizeChannels(looped, ambientTuning.targetRms, ambientTuning.ceiling);
				return toBuffer(current, looped, decoded.sampleRate);
			} catch {
				continue;
			}
		}
		return null;
	}
	function conclude(mine, buffer) {
		if (destroyed || mine !== attempt || !inFlight) return;
		clearTimer();
		inFlight = false;
		aborter = null;
		if (buffer) buffers.recording = buffer;
		else if (selected === "recording") {
			selected = "procedural";
			failed = true;
		}
		retarget();
		refresh();
	}
	function ensureDownload() {
		if (destroyed || !sounding || !context || selected !== "recording" || buffers.recording || inFlight) return;
		attempt += 1;
		const mine = attempt;
		const controller = typeof AbortController === "function" ? new AbortController() : null;
		inFlight = true;
		aborter = controller;
		timer = setTimeout(() => {
			controller?.abort();
			conclude(mine, null);
		}, timeoutMs);
		loadRecording(context, controller?.signal ?? null).then((buffer) => conclude(mine, buffer), () => conclude(mine, null));
	}
	async function renderBed(current) {
		const channels = await renderProceduralBed(deps.random, yieldToMain, proceduralConfig.loopSeconds ?? ambientTuning.loopSeconds, proceduralConfig.crossfadeSeconds ?? ambientTuning.crossfadeSeconds);
		buffers.procedural = toBuffer(current, channels, ambientTuning.bedSampleRate);
	}
	return {
		get status() {
			return status;
		},
		load(current) {
			context = current;
			if (!loading) loading = renderBed(current).catch((error) => {
				loading = null;
				throw error;
			});
			return loading;
		},
		start(current, output) {
			if (destroyed || started || !buffers.procedural) return;
			context = current;
			destination = output;
			createLayer("procedural", current, output, 1);
			blend = {
				start: current.currentTime,
				duration: 0,
				from: 0,
				to: 0
			};
			target = "procedural";
			started = true;
			refresh();
		},
		setSounding(next) {
			if (destroyed || next === sounding) return;
			sounding = next;
			if (sounding) {
				ensureDownload();
				retarget();
			}
			refresh();
		},
		select(kind) {
			if (destroyed || kind !== "procedural" && kind !== "recording" || kind === selected) return;
			selected = kind;
			if (kind === "recording") failed = false;
			ensureDownload();
			retarget();
			refresh();
		},
		destroy() {
			destroyed = true;
			clearTimer();
			aborter?.abort();
			aborter = null;
			for (const kind of ["procedural", "recording"]) {
				const layer = layers[kind];
				if (layer) {
					stopQuietly(layer.source);
					layer.source.disconnect();
					layer.gain.disconnect();
				}
				layers[kind] = null;
				buffers[kind] = null;
			}
			inFlight = false;
		}
	};
}
// src/lib/audio/context.ts
let primed = null;
function createContext() {
	const scope = globalThis;
	const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
	if (!Constructor) throw new Error("Web Audio no está disponible");
	return new Constructor({ latencyHint: "interactive" });
}
function resumeContext(context) {
	try {
		return context.resume();
	} catch (error) {
		return Promise.reject(error);
	}
}
function suspendContext(context) {
	try {
		return context.suspend();
	} catch (error) {
		return Promise.reject(error);
	}
}
function unlock(context) {
	try {
		const source = context.createBufferSource();
		source.buffer = context.createBuffer(1, 1, 22050);
		source.connect(context.destination);
		source.start(0);
	} catch {
		return;
	}
}
function takePrimedContext() {
	const taken = primed;
	primed = null;
	return taken && taken.state !== "closed" ? taken : null;
}
// src/lib/audio/volume.ts
const volumeTuning = {
	exponent: 2,
	glideSeconds: .04
};
function volumeToGain(level) {
	return unit(level, 0) ** volumeTuning.exponent;
}
// src/lib/audio/engine.ts
const defaultLimiter = {
	threshold: -3,
	knee: 0,
	ratio: 20,
	attack: .002,
	release: .12
};
const engineTuning = {
	masterLevel: .8,
	fadeInSeconds: .35,
	fadeOutSeconds: .06,
	suspendDelayMs: 350,
	loadTimeoutMs: 1e4
};
function ignore() {}
function defaultCreateContext() {
	return takePrimedContext() ?? createContext();
}
function defaultVisibility() {
	return typeof document === "undefined" ? null : document;
}
function createEngine(options) {
	const listeners = /* @__PURE__ */ new Set();
	const visibility = options.visibility === void 0 ? defaultVisibility() : options.visibility;
	const masterLevel = options.masterLevel ?? engineTuning.masterLevel;
	const loadTimeoutMs = options.loadTimeoutMs ?? engineTuning.loadTimeoutMs;
	const suspendDelayMs = options.suspendDelayMs ?? engineTuning.suspendDelayMs;
	let context = null;
	let master = null;
	let state = "off";
	let volume = 1;
	let failure = null;
	let wanted = false;
	let starting = false;
	let hidden = Boolean(visibility?.hidden);
	let retried = false;
	let epoch = 0;
	let announced = false;
	let destroyed = false;
	let preparing = null;
	let resuming = null;
	let suspending = null;
	let suspendTimer = null;
	let loadTimer = null;
	function notify() {
		for (const listener of [...listeners]) listener(state);
	}
	function clearSuspendTimer() {
		if (suspendTimer !== null) clearTimeout(suspendTimer);
		suspendTimer = null;
	}
	function clearLoadTimer() {
		if (loadTimer !== null) clearTimeout(loadTimer);
		loadTimer = null;
	}
	function quietly(action) {
		try {
			action()?.catch(() => void 0);
		} catch {
			return;
		}
	}
	function wantsRunning() {
		return wanted && !hidden;
	}
	function scheduleSuspend() {
		clearSuspendTimer();
		suspendTimer = setTimeout(() => {
			suspendTimer = null;
			suspendIfIdle();
		}, suspendDelayMs);
	}
	function ensureSuspend() {
		if (suspendTimer !== null || suspending || wantsRunning()) return;
		if (context && context.state === "running") scheduleSuspend();
	}
	function suspendIfIdle() {
		const target = context;
		if (!target || destroyed || wantsRunning() || suspending || resuming || target.state !== "running") return;
		const operation = suspendContext(target);
		suspending = operation;
		const finish = () => {
			if (suspending !== operation || destroyed) return;
			suspending = null;
			update();
			resumeIfNeeded();
		};
		operation.then(finish, finish);
	}
	function resumeAfterSuspend(target) {
		if (destroyed || context !== target || !wantsRunning()) return Promise.resolve();
		if (target.state === "running" || target.state === "closed") return Promise.resolve();
		return resumeContext(target);
	}
	function startResume(target, gesture) {
		const flight = resuming;
		if (flight && flight.target === target && (!gesture || flight.gesture || suspending)) return flight.operation;
		const waiting = suspending;
		const operation = waiting ? waiting.then(ignore, ignore).then(() => resumeAfterSuspend(target)) : resumeContext(target);
		const started = {
			target,
			operation,
			gesture: gesture && !waiting
		};
		resuming = started;
		const finish = () => {
			if (resuming !== started || destroyed) return;
			resuming = null;
			update();
			ensureSuspend();
		};
		operation.then(finish, finish);
		return operation;
	}
	function resumeIfNeeded() {
		const target = context;
		if (!target || destroyed || !wantsRunning() || resuming || suspending) return;
		if (target.state === "running" || target.state === "closed") return;
		clearSuspendTimer();
		startResume(target, false);
	}
	function derive() {
		if (!wanted) return "off";
		if (starting) return "loading";
		if (hidden || !context || context.state !== "running" || suspending) return "interrupted";
		return "on";
	}
	function targetLevel() {
		return masterLevel * volumeToGain(volume);
	}
	function glideMaster() {
		if (!context || !master) return;
		const param = master.gain;
		const now = context.currentTime;
		const current = param.value;
		param.cancelScheduledValues(now);
		param.setValueAtTime(current, now);
		param.linearRampToValueAtTime(targetLevel(), now + volumeTuning.glideSeconds);
	}
	function setLevel(previous, next) {
		if (!context || !master) return;
		const now = context.currentTime;
		if (next === "on") {
			clearSuspendTimer();
			master.gain.cancelScheduledValues(now);
			master.gain.setTargetAtTime(targetLevel(), now, engineTuning.fadeInSeconds);
			return;
		}
		if (previous === "on") {
			master.gain.cancelScheduledValues(now);
			master.gain.setTargetAtTime(0, now, engineTuning.fadeOutSeconds);
		}
		if (!wanted || hidden) scheduleSuspend();
	}
	function update() {
		const next = derive();
		if (next === state) return;
		const previous = state;
		state = next;
		if (next === "interrupted") retried = false;
		setLevel(previous, next);
		notify();
	}
	function fail() {
		epoch += 1;
		wanted = false;
		starting = false;
		failure = "unavailable";
		clearLoadTimer();
		const changed = derive() !== state;
		update();
		if (!changed) notify();
	}
	function ensureContext() {
		if (context) return context;
		const created = (options.createContext ?? defaultCreateContext)();
		const gain = created.createGain();
		gain.gain.value = 0;
		const limiter = created.createDynamicsCompressor();
		const settings = {
			...defaultLimiter,
			...options.limiter
		};
		limiter.threshold.value = settings.threshold;
		limiter.knee.value = settings.knee;
		limiter.ratio.value = settings.ratio;
		limiter.attack.value = settings.attack;
		limiter.release.value = settings.release;
		gain.connect(limiter);
		limiter.connect(created.destination);
		created.addEventListener("statechange", onStateChange);
		context = created;
		master = gain;
		options.onContext?.(created, gain);
		return created;
	}
	function turnOn() {
		epoch += 1;
		const mine = epoch;
		failure = null;
		let current;
		try {
			current = ensureContext();
		} catch {
			fail();
			return;
		}
		wanted = true;
		starting = true;
		retried = false;
		unlock(current);
		const resumed = startResume(current, true);
		if (!preparing) preparing = options.prepare(current).catch((error) => {
			preparing = null;
			throw error;
		});
		clearLoadTimer();
		loadTimer = setTimeout(() => {
			if (mine === epoch && starting) fail();
		}, loadTimeoutMs);
		update();
		Promise.all([resumed, preparing]).then(() => {
			if (mine !== epoch || destroyed) return;
			clearLoadTimer();
			starting = false;
			if (!announced && master) {
				announced = true;
				options.onReady?.(current, master);
			}
			update();
		}, () => {
			if (mine === epoch && !destroyed) fail();
		});
	}
	function turnOff() {
		epoch += 1;
		wanted = false;
		starting = false;
		clearLoadTimer();
		update();
		ensureSuspend();
	}
	function retry() {
		retried = true;
		if (context) startResume(context, true);
	}
	function onStateChange() {
		update();
		resumeIfNeeded();
		ensureSuspend();
	}
	function onVisibility() {
		hidden = Boolean(visibility?.hidden);
		if (!context) return;
		resumeIfNeeded();
		update();
		ensureSuspend();
	}
	visibility?.addEventListener("visibilitychange", onVisibility);
	return {
		get state() {
			return state;
		},
		get failure() {
			return failure;
		},
		get context() {
			return context;
		},
		get volume() {
			return volume;
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		setVolume(level) {
			if (destroyed) return;
			const next = unit(level, volume);
			if (next === volume) return;
			volume = next;
			if (state === "on") glideMaster();
		},
		toggle() {
			if (destroyed) return;
			if (!wanted) {
				turnOn();
				return;
			}
			if (state === "interrupted" && !retried) {
				retry();
				return;
			}
			turnOff();
		},
		destroy() {
			if (destroyed) return;
			destroyed = true;
			epoch += 1;
			wanted = false;
			starting = false;
			clearLoadTimer();
			clearSuspendTimer();
			resuming = null;
			suspending = null;
			visibility?.removeEventListener("visibilitychange", onVisibility);
			const closing = context;
			if (state !== "off") {
				state = "off";
				notify();
			}
			listeners.clear();
			if (closing) {
				closing.removeEventListener("statechange", onStateChange);
				quietly(() => closing.close());
			}
			context = null;
			master = null;
		}
	};
}
// src/lib/audio/index.ts
function createAudio(options = {}) {
	const random = options.random ?? Math.random;
	const clock = options.clock ?? (() => performance.now());
	const listeners = /* @__PURE__ */ new Set();
	let announced = null;
	let syncing = false;
	let player = null;
	function emit(state) {
		announced = ambient.status;
		for (const listener of [...listeners]) listener(state);
	}
	const ambient = createAmbient({
		config: options.ambient ?? {},
		random,
		recordingTimeoutMs: options.engine?.loadTimeoutMs ?? engineTuning.loadTimeoutMs,
		onChange: () => {
			if (!syncing && ambient.status !== announced) emit(engine.state);
		},
		...options.fetch ? { fetch: options.fetch } : {},
		...options.yieldToMain ? { yieldToMain: options.yieldToMain } : {}
	});
	announced = ambient.status;
	const engine = createEngine({
		...options.engine,
		prepare: (context) => ambient.load(context),
		onContext: (context, output) => {
			player = createDropPlayer({
				context,
				output,
				voices: createVoicePool(options.voices),
				random,
				clock
			});
		},
		onReady: (context, output) => ambient.start(context, output)
	});
	engine.subscribe((state) => {
		if (state !== "on") player?.silence();
		syncing = true;
		ambient.setSounding(state === "on");
		syncing = false;
		emit(state);
	});
	return {
		get state() {
			return engine.state;
		},
		get failure() {
			return engine.failure;
		},
		get volume() {
			return engine.volume;
		},
		get ambient() {
			return ambient.status;
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		setVolume: engine.setVolume,
		setAmbient(kind) {
			ambient.select(kind);
		},
		toggle: engine.toggle,
		drop(event) {
			if (engine.state !== "on" || !player) return false;
			return player.play(event);
		},
		destroy() {
			engine.destroy();
			player?.destroy();
			player = null;
			ambient.destroy();
			listeners.clear();
		}
	};
}
export { createAudio, defaultRecordingUrls, defaultVoiceLimits, volumeToGain };
