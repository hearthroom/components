//! Score synthesizer (wasm inside an AudioWorklet): the conductor decides what to play, this decides how it sounds.
//! Instruments are physical/spectral models, no samples: piano = inharmonic modal partials plus hammer; strings and pads = band-limited saw ensembles plus state-variable filters;
//! choir = formants; pluck = Karplus-Strong; bells and music box = modal synthesis; flute = sines plus breath; synthesized drums. One FDN reverb per bus.
//! The interface is plain C functions (no wasm-bindgen) so the worklet can instantiate synchronously:
//!   init(sample_rate) / note(start_frame, inst, freq, dur_s, vel, bus) / render(frame0, n) -> *const f32 (music L,R then effects L,R, n samples each)

use std::f32::consts::PI;

const MAX_VOICES: usize = 96;
const KS_LEN: usize = 4096;
const MAX_BLOCK: usize = 512;
const MAX_PENDING: usize = 1024;

// Instrument numbers (must match INST in conductor.mjs)
const PIANO: u32 = 0;
const STRINGS: u32 = 1;
const PAD: u32 = 2;
const CHOIR: u32 = 3;
const FLUTE: u32 = 4;
const BELL: u32 = 5;
const BOX: u32 = 6;
const PLUCK: u32 = 7;
const BASS: u32 = 8;
const DRONE: u32 = 9;
const BRASS: u32 = 10;
const SQUARE: u32 = 11;
const VIOLIN: u32 = 12;   // bowed strings: first/second violins and violas (range chosen by the conductor)
const CELLO: u32 = 13;
// Woodwinds and brass: oboe, clarinet, bassoon, French horn
const OBOE: u32 = 14;
const CLARINET: u32 = 15;
const BASSOON: u32 = 16;
const HORN: u32 = 17;
// Timpani (pitched drum following the chord root) and celesta
const TIMP: u32 = 18;
const CELESTA: u32 = 19;
const KICK: u32 = 20;
const SNARE: u32 = 21;
const HAT: u32 = 22;
const TOM: u32 = 23;
const ACCORDION: u32 = 24;   // accordion: two slightly detuned reed ranks (musette) plus bellows
// Pipe organ and solo voices
const ORGAN: u32 = 25;   // full organ (principal 8' + 4' + 2 2/3' + 2' + mixture)
const ORGANF: u32 = 26;   // soft organ stops (stopped 8' + flute 4'): pads
const VOICE: u32 = 27;   // solo soprano: head voice, bright vowels, delayed vibrato
const VOICET: u32 = 28;   // solo voice: chest voice, darker vowels, almost no vibrato
const VOICEI: u32 = 29;   // distorted low voice: formants shifted down, period-doubling rasp, soft clipping
const EGUITAR: u32 = 30;   // electric guitar: plucked string plus overdrive plus cabinet
const TAMB: u32 = 31;   // tambourine
// Synth family: pulse, sine/FM and saw voices
const PULSE: u32 = 32;   // narrow pulse (25%) with slow pulse-width modulation: 8-bit lead
const EPIANO: u32 = 33;   // FM electric piano (tine plus hammer): clean lead
const SAW: u32 = 34;   // five detuned saws (supersaw) plus filter sweep: lead and pad
const SUB: u32 = 35;   // sub bass (sine plus soft clipping for harmonics, so pitch survives phone speakers): rhythm-section bass
const SYNPLUCK: u32 = 36;   // analog-style pluck: saw plus resonant low-pass with a fast filter envelope, for arpeggios
const CLAP: u32 = 37;   // clap (three staggered layers of band-passed noise)
const TICK: u32 = 38;   // woodblock-like tick (log entries, typing): short, unpitched

#[derive(Clone, Copy, Default)]
struct Svf {
	ic1: f32,
	ic2: f32,
}
impl Svf {
	/// TPT state-variable filter (Zavalishin); returns (low-pass, band-pass, high-pass)
	#[inline]
	fn run(&mut self, x: f32, cutoff: f32, q: f32, sr: f32) -> (f32, f32, f32) {
		let g = (PI * (cutoff.min(sr * 0.45) / sr)).tan();
		let k = 1.0 / q.max(0.1);
		let a1 = 1.0 / (1.0 + g * (g + k));
		let v3 = x - self.ic2;
		let v1 = a1 * self.ic1 + g * a1 * v3;
		let v2 = self.ic2 + g * v1;
		self.ic1 = 2.0 * v1 - self.ic1;
		self.ic2 = 2.0 * v2 - self.ic2;
		(v2, v1, x - k * v1 - v2)
	}
}

#[inline]
fn poly_blep(t: f32, dt: f32) -> f32 {
	if t < dt {
		let t = t / dt;
		t + t - t * t - 1.0
	} else if t > 1.0 - dt {
		let t = (t - 1.0) / dt;
		t * t + t + t + 1.0
	} else {
		0.0
	}
}
#[inline]
fn saw(ph: f32, dt: f32) -> f32 {
	2.0 * ph - 1.0 - poly_blep(ph, dt)
}
#[inline]
fn pulse(ph: f32, dt: f32) -> f32 {
	let mut v = if ph < 0.5 { 1.0 } else { -1.0 };
	v += poly_blep(ph, dt);
	let p2 = (ph + 0.5) % 1.0;
	v -= poly_blep(p2, dt);
	v
}
/// Band-limited pulse of any duty cycle (fraction high), DC removed
#[inline]
fn pulse_d(ph: f32, dt: f32, d: f32) -> f32 {
	let mut v = if ph < d { 1.0 } else { -1.0 };
	v += poly_blep(ph, dt);
	v -= poly_blep((ph + 1.0 - d) % 1.0, dt);
	v - (2.0 * d - 1.0)
}
const SIN_N: usize = 4096;
static mut SIN: [f32; SIN_N + 1] = [0.0; SIN_N + 1];
/// Table-lookup sine (phase 0..1): wasm has no hardware sin, so a table with linear interpolation is much faster
#[inline]
#[allow(static_mut_refs)]
fn fsin(ph: f32) -> f32 {
	let x = (ph - ph.floor()) * SIN_N as f32;
	let i = x as usize;
	let fr = x - i as f32;
	unsafe { SIN[i] + (SIN[i + 1] - SIN[i]) * fr }
}

struct Rng(u32);
impl Rng {
	#[inline]
	fn next(&mut self) -> f32 {
		self.0 ^= self.0 << 13;
		self.0 ^= self.0 >> 17;
		self.0 ^= self.0 << 5;
		(self.0 as f32 / u32::MAX as f32) * 2.0 - 1.0
	}
}

struct Voice {
	on: bool,
	inst: u32,
	bus: usize,
	start: f64,
	t: f32,
	dur: f32,
	rel: f32,
	freq: f32,
	vel: f32,
	pan: f32,
	ring: [f32; 64],
	rpos: usize,
	shadow: f32,
	ph: [f32; 16],
	f1: Svf,
	f2: Svf,
	f3: Svf,
	f4: Svf,
	from: f32,
	glide: f32,
	ks: Vec<f32>,
	ks_len: usize,
	ks_pos: usize,
	ks_last: f32,
	amp: [f32; 16],
	dmul: [f32; 16],
	pinc: [f32; 16],
	np: usize,
	ks_fb: f32,
	ks_c: f32,
	ks_x1: f32,
	rng: Rng,
	age: u64,
}

impl Voice {
	fn new(i: usize) -> Self {
		Voice {
			on: false,
			inst: 0,
			bus: 0,
			start: 0.0,
			t: 0.0,
			dur: 0.0,
			rel: 0.3,
			freq: 440.0,
			vel: 0.0,
			pan: 0.0,
			ring: [0.0; 64],
			rpos: 0,
			shadow: 0.0,
			ph: [0.0; 16],
			f1: Svf::default(),
			f2: Svf::default(),
			f3: Svf::default(),
			f4: Svf::default(),
			from: 0.0,
			glide: 0.0,
			ks: vec![0.0; KS_LEN],
			ks_len: 1,
			ks_pos: 0,
			ks_last: 0.0,
			amp: [0.0; 16],
			dmul: [1.0; 16],
			pinc: [0.0; 16],
			np: 0,
			ks_fb: 0.996,
			ks_c: 0.0,
			ks_x1: 0.0,
			rng: Rng(0x9E37_79B9 ^ (i as u32).wrapping_mul(2_654_435_761)),
			age: 0,
		}
	}
}

/// Attack/release envelope: attack seconds, sustain until dur, then a linear release over rel seconds
#[inline]
fn ar(t: f32, attack: f32, dur: f32, rel: f32) -> f32 {
	if t < attack {
		t / attack.max(1e-4)
	} else if t < dur {
		1.0
	} else {
		(1.0 - (t - dur) / rel.max(1e-4)).max(0.0)
	}
}

struct Fdn {
	buf: Vec<f32>,
	off: [usize; 8],
	len: [usize; 8],
	pos: [usize; 8],
	lp: [f32; 8],
}
impl Fdn {
	fn new(sr: f32) -> Self {
		let base = [1557usize, 1617, 1491, 1422, 1277, 1356, 1188, 1116];
		let mut len = [0usize; 8];
		let mut off = [0usize; 8];
		let mut total = 0;
		for i in 0..8 {
			len[i] = ((base[i] as f32) * sr / 44100.0 * 1.3) as usize;
			off[i] = total;
			total += len[i];
		}
		Fdn { buf: vec![0.0; total], off, len, pos: [0; 8], lp: [0.0; 8] }
	}
	/// 8 delay lines, Householder feedback matrix and in-loop damping: a long, smooth, non-metallic reverb
	#[inline]
	fn run(&mut self, x: f32, fb: f32, damp: f32) -> (f32, f32) {
		let mut o = [0.0f32; 8];
		let mut sum = 0.0;
		for i in 0..8 {
			let v = self.buf[self.off[i] + self.pos[i]];
			self.lp[i] += (v - self.lp[i]) * damp;
			o[i] = self.lp[i];
			sum += o[i];
		}
		let h = sum * 0.25;
		for i in 0..8 {
			let w = (o[i] - h) * fb + x;
			self.buf[self.off[i] + self.pos[i]] = w;
			self.pos[i] += 1;
			if self.pos[i] >= self.len[i] {
				self.pos[i] = 0;
			}
		}
		(o[0] + o[2] + o[4] + o[6], o[1] + o[3] + o[5] + o[7])
	}
}

struct Pending {
	pan: f32,
	from: f32,
	glide: f32,
	start: f64,
	inst: u32,
	freq: f32,
	dur: f32,
	vel: f32,
	bus: u32,
}

struct Synth {
	sr: f32,
	voices: Vec<Voice>,
	pending: Vec<Pending>,
	out: Vec<f32>,
	rev: [Fdn; 2],
	send: Vec<f32>,
	age: u64,
	space: u32,
	width: f32,
	wet: f32,
	quality: u32,
}

static mut SYNTH: Option<Synth> = None;

#[allow(static_mut_refs)]
fn synth() -> &'static mut Synth {
	unsafe { SYNTH.as_mut().expect("init first") }
}

#[no_mangle]
pub extern "C" fn init(sr: f32) {
	unsafe {
		for i in 0..=SIN_N {
			SIN[i] = (i as f32 / SIN_N as f32 * 2.0 * PI).sin();
		}
		SYNTH = Some(Synth {
			sr,
			voices: (0..MAX_VOICES).map(Voice::new).collect(),
			pending: Vec::with_capacity(MAX_PENDING),
			out: vec![0.0; MAX_BLOCK * 4],
			rev: [Fdn::new(sr), Fdn::new(sr)],
			send: vec![0.0; MAX_BLOCK * 2],
			age: 0,
			space: 0,
			width: 0.75,
			wet: 1.0,
			quality: 1,
		});
	}
}

#[no_mangle]
pub extern "C" fn note(start_frame: f64, inst: u32, freq: f32, dur: f32, vel: f32, bus: u32) {
	let s = synth();
	if s.pending.len() < MAX_PENDING {
		s.pending.push(Pending { start: start_frame, inst, freq, dur, vel, bus, pan: f32::NAN, from: 0.0, glide: 0.0 });
	}
}

/// Note with an explicit pan (-1 left to 1 right), e.g. a voice following its on-screen position or an effect from its direction
#[no_mangle]
pub extern "C" fn note_at(start_frame: f64, inst: u32, freq: f32, dur: f32, vel: f32, bus: u32, pan: f32) {
	let s = synth();
	if s.pending.len() < MAX_PENDING {
		s.pending.push(Pending { start: start_frame, inst, freq, dur, vel, bus, pan: pan.clamp(-1.0, 1.0), from: 0.0, glide: 0.0 });
	}
}

/// Legato glide note (solo voice): slides from from_freq to freq over glide seconds (portamento); pan NaN uses the instrument's own seat
#[no_mangle]
pub extern "C" fn note_glide(start_frame: f64, inst: u32, freq: f32, dur: f32, vel: f32, bus: u32, pan: f32, from_freq: f32, glide: f32) {
	let s = synth();
	if s.pending.len() < MAX_PENDING {
		s.pending.push(Pending { start: start_frame, inst, freq, dur, vel, bus, pan: if pan.is_nan() { f32::NAN } else { pan.clamp(-1.0, 1.0) }, from: from_freq.max(0.0), glide: glide.clamp(0.0, 0.5) });
	}
}

/// Space mode: 0 = speakers (equal-power pan, narrowed width to limit crosstalk), 1 = headphones (binaural: time and level differences plus head-shadow low-pass, the main HRTF cues)
#[no_mangle]
pub extern "C" fn set_space(mode: u32, width: f32) {
	let s = synth();
	s.space = mode.min(1);
	s.width = width.clamp(0.0, 1.0);
}

/// Quality level (1 = full, 0 = low power: string section 5 -> 3 voices, pad 4 -> 2); the worklet lowers it automatically under load
#[no_mangle]
pub extern "C" fn set_quality(q: u32) {
	synth().quality = q.min(1);
}

/// Reverb amount (0 = dry, for offline measurement of the raw instrument spectrum; default 1)
#[no_mangle]
pub extern "C" fn set_wet(w: f32) {
	synth().wet = w.clamp(0.0, 1.0);
}

/// Stop all sound (hard scene cuts, hidden page)
#[no_mangle]
pub extern "C" fn panic_stop() {
	let s = synth();
	s.pending.clear();
	for v in s.voices.iter_mut() {
		v.on = false;
	}
}

fn release_of(inst: u32) -> f32 {
	match inst {
		PIANO => 0.35,
		STRINGS => 0.45,
		PAD => 1.2,
		CHOIR => 0.8,
		FLUTE => 0.12,
		BELL => 1.4,
		BOX => 0.7,
		PLUCK => 0.08,
		BASS => 0.12,
		DRONE => 1.0,
		BRASS => 0.15,
		SQUARE => 0.04,
		VIOLIN => 0.28,
		CELLO => 0.35,
		OBOE | CLARINET => 0.1,
		ACCORDION => 0.09,
		ORGAN | ORGANF => 0.12,
		VOICE | VOICET | VOICEI => 0.1,
		EGUITAR => 0.1,
		TAMB => 0.3,
		PULSE => 0.05,
		EPIANO => 0.28,
		SAW => 0.16,
		SUB => 0.09,
		SYNPLUCK => 0.05,
		BASSOON => 0.12,
		HORN => 0.3,
		TIMP => 1.2,
		CELESTA => 0.9,
		_ => 0.02,
	}
}

/// Reverb send level per instrument
fn send_of(inst: u32) -> f32 {
	match inst {
		PIANO => 0.28,
		STRINGS | PAD | CHOIR => 0.42,
		FLUTE => 0.32,
		BELL | BOX => 0.38,
		PLUCK => 0.25,
		BASS | DRONE => 0.06,
		BRASS => 0.22,
		SQUARE => 0.15,
		VIOLIN | CELLO => 0.4,
		OBOE | CLARINET | BASSOON => 0.3,
		ACCORDION => 0.26,
		ORGAN | ORGANF => 0.55,   // a church: most of a pipe's sound is the room
		VOICE | VOICET => 0.38,
		VOICEI => 0.3,
		EGUITAR => 0.18,
		TAMB => 0.12,
		PULSE => 0.12,
		EPIANO => 0.3,
		SAW => 0.32,
		SUB => 0.04,
		SYNPLUCK => 0.2,
		CLAP => 0.22,
		TICK => 0.04,
		HORN => 0.45,
		TIMP => 0.25,
		CELESTA => 0.5,
		KICK | TOM => 0.05,
		SNARE => 0.18,
		_ => 0.1,
	}
}

fn start_voice(s: &mut Synth, p: &Pending) {
	s.age += 1;
	let idx = match s.voices.iter().position(|v| !v.on) {
		Some(i) => i,
		None => {
			let mut oldest = 0;
			for (i, v) in s.voices.iter().enumerate() {
				if v.age < s.voices[oldest].age {
					oldest = i;
				}
			}
			oldest
		}
	};
	let sr = s.sr;
	let age = s.age;
	let v = &mut s.voices[idx];
	v.on = true;
	v.inst = p.inst;
	v.bus = (p.bus as usize).min(1);
	v.start = p.start;
	v.t = 0.0;
	v.dur = p.dur.max(0.01);
	v.rel = release_of(p.inst);
	v.freq = p.freq.max(20.0);
	v.vel = p.vel;
	v.ph = [0.0; 16];
	for k in 0..16 {
		v.ph[k] = (v.rng.next() * 0.5 + 0.5) * if p.inst == PIANO || p.inst == EPIANO { 0.0 } else { 1.0 };
	}
	// ph[8..16]: per-voice vibrato start phase (radians, 0..2pi) so players in a section are not in sync
	if p.inst != PIANO && p.inst != EPIANO {
		for k in 8..16 {
			v.ph[k] *= 2.0 * PI;
		}
	}
	v.f1 = Svf::default();
	v.f2 = Svf::default();
	v.f3 = Svf::default();
	v.f4 = Svf::default();
	v.from = p.from;
	v.glide = p.glide;
	v.amp[0] = 0.0;
	v.ks_x1 = 0.0;
	v.ks_c = 0.0;
	v.age = age;
	// Pan follows an orchestral seating plan (audience view): first violins left, second violins left of centre, violas (string pad) right of centre, cellos right,
	// bass and drums centre, harp and piano back left, woodwinds centre-left, brass back right; each note in a section spreads a little (a row of players is not a point)
	let seat = match p.inst {
		VIOLIN => -0.55,
		STRINGS => 0.2,
		CELLO => 0.45,
		PAD | CHOIR => 0.0,
		PLUCK | PIANO => -0.35,
		FLUTE => -0.12,
		BRASS | SQUARE => 0.32,
		OBOE => -0.05,
		ACCORDION => -0.2,
		EGUITAR => -0.3,
		TAMB => 0.35,
		PULSE => 0.3,
		EPIANO => -0.25,
		SAW => 0.0,
		SYNPLUCK => 0.1,
		TICK => -0.2,
		CLARINET => 0.08,
		BASSOON => 0.18,
		HORN => 0.38,
		TIMP => 0.25,
		CELESTA => -0.3,
		BELL | BOX => 0.15,
		_ => 0.0,
	};
	let spread = match p.inst {
		VIOLIN | STRINGS | CELLO | PAD | CHOIR => 0.18,
		BASS | DRONE | KICK | SNARE | TOM | VOICE | VOICET | VOICEI | SUB | CLAP | TICK => 0.0,
		SAW => 0.3,
		_ => 0.1,
	};
	v.pan = if p.pan.is_nan() { (seat + v.rng.next() * spread).clamp(-0.95, 0.95) } else { p.pan };
	if p.pan.is_nan() && (p.inst == ORGAN || p.inst == ORGANF) {
		// Organ pipe layout: low pipes in the middle, higher pipes further out, alternating semitones left and right (C and C-sharp chests)
		let m = (12.0 * (v.freq / 440.0).log2() + 69.0).round() as i32;
		let w = ((m as f32 - 36.0) / 48.0).clamp(0.0, 1.0) * 0.7;
		v.pan = if m % 2 == 0 { -w } else { w };
	}
	v.ring = [0.0; 64];
	v.rpos = 0;
	v.shadow = 0.0;
	if p.inst == PIANO {
		// Precomputed modal partials: f_k = k f sqrt(1 + B k^2), amplitude, per-sample decay factor
		// Inharmonicity B rises with register (Fletcher & Rossing: about 0.0004 at middle C, roughly x1.9 per octave up; about 0.0002 in the lowest range)
		let b = (0.0004 * (v.freq / 261.6).powf(0.93)).clamp(0.0002, 0.012);
		let bright = 0.6 + 0.4 * p.vel.min(1.0);
		let fdec = (v.freq / 261.6).sqrt();
		v.np = 0;
		for k in 0..16 {
			let kk = (k + 1) as f32;
			let fk = kk * v.freq * (1.0 + b * kk * kk).sqrt();
			if fk > sr * 0.45 || fk > 12000.0 {
				break;
			}
			v.pinc[k] = fk / sr;
			v.amp[k] = bright.powf(kk - 1.0) / kk.powf(1.1);
			v.dmul[k] = (-(0.55 + 0.45 * kk) * fdec / sr).exp();
			v.np = k + 1;
		}
	}
	if p.inst == PLUCK || p.inst == EGUITAR {
		v.ks_fb = if p.inst == EGUITAR { 0.9985_f32.powf(440.0 / v.freq.max(60.0) * 0.25 + 0.75) } else { 0.996_f32.powf(440.0 / v.freq.max(60.0) * 0.25 + 0.75) };   // an electric guitar's solid body sustains longer
		// Tuning: the loop averages in place, writing back the mean of ks[i] and the next (newer) cell, so one pass delays n - 0.5 samples;
		// add the all-pass fractional delay d: n - 0.5 + d = sr/f. The integer part is the delay line, the fraction a first-order all-pass (Jaffe & Smith 1983).
		let total = (sr / v.freq + 0.5).max(2.0);
		let mut n = total.floor();
		let mut d = total - n;
		if d < 0.1 && n > 2.0 {
			n -= 1.0;
			d += 1.0;
		}
		let n = (n as usize).clamp(2, KS_LEN - 1);
		v.ks_c = (1.0 - d) / (1.0 + d);
		v.ks_x1 = 0.0;
		v.ks_len = n;
		v.ks_pos = 0;
		// Excitation = pluck: the string is pulled into a triangle (pluck point at 0.3 of its length) and released; partials fall as sin(k pi beta)/k^2 with the fundamental strongest (Fletcher & Rossing 2.6),
		// plus a little noise for nail/finger texture; a harder pluck is brighter (less low-pass)
		let mut lp = 0.0;
		let bright = 0.35 + 0.5 * p.vel.min(1.0);
		let beta = 0.3;
		for i in 0..n {
			let x = i as f32 / n as f32;
			let tri = if x < beta { x / beta } else { (1.0 - x) / (1.0 - beta) };
			let e = tri * 1.6 + v.rng.next() * 0.15;
			lp += (e - lp) * bright;
			v.ks[i] = lp;
		}
		// Remove DC: the loop gain at DC is close to 1, so the noise mean would stay on the string
		let mean = v.ks[..n].iter().sum::<f32>() / n as f32;
		for i in 0..n {
			v.ks[i] -= mean;
		}
		v.ks_last = 0.0;
	}
}

#[inline]
fn voice_sample(v: &mut Voice, sr: f32, lowq: bool) -> f32 {
	let t = v.t;
	let f = v.freq;
	let dt = f / sr;
	let end = v.dur + v.rel;
	if t > end + 0.05 {
		v.on = false;
		return 0.0;
	}
	let out = match v.inst {
		PIANO => {
			let mut s = 0.0;
			for k in 0..v.np {
				v.ph[k] = (v.ph[k] + v.pinc[k]) % 1.0;
				s += fsin(v.ph[k]) * v.amp[k];
				v.amp[k] *= v.dmul[k];
			}
			let ham = if t < 0.05 { v.rng.next() * (-t * 140.0).exp() * 0.12 } else { 0.0 };
			let (_, hb, _) = v.f1.run(ham, f * 4.0, 0.7, sr);
			let damper = if t < v.dur { 1.0 } else { (-(t - v.dur) * 14.0).exp() };
			(s * 0.55 + hb) * damper
		}
		STRINGS | PAD | CHOIR | DRONE => {
			let (n, det, att): (usize, f32, f32) = match v.inst {
				STRINGS => (if lowq { 2 } else { 3 }, 0.0026, 0.22),
				PAD => (if lowq { 2 } else { 4 }, 0.0055, 0.9),
				CHOIR => (3, 0.004, 0.45),
				_ => (2, 0.003, 1.0),
			};
			// Delayed vibrato: fades in from 0.3 s after the attack
			let vd = if v.inst == STRINGS { 0.0065 } else if v.inst == CHOIR { 0.006 } else { 0.0 };
			let ramp = ((t - 0.3) / 0.6).clamp(0.0, 1.0);
			let mut s = 0.0;
			for k in 0..n {
				let d = 1.0 + det * (k as f32 - (n as f32 - 1.0) / 2.0);
				// Independent vibrato per voice: a section or choir is many people, and moving in phase would sound like one person wobbling
				let vib = 1.0 + vd * ramp * (t * 5.3 * (1.0 + 0.05 * k as f32) * 2.0 * PI + v.ph[8 + k]).sin();
				let dtk = dt * d * vib;
				v.ph[k] = (v.ph[k] + dtk) % 1.0;
				s += saw(v.ph[k], dtk);
			}
			s /= n as f32;
			let env = ar(t, att.min(v.dur * 0.5), v.dur, v.rel);
			match v.inst {
				CHOIR => {
					// Formants of the vowel "ah"
					let (_, a, _) = v.f1.run(s, 730.0, 6.0, sr);
					let (_, b2, _) = v.f2.run(s, 1090.0, 8.0, sr);
					let (_, c, _) = v.f3.run(s, 2440.0, 10.0, sr);
					// Fundamentals near the first "ah" formant (730 Hz) get boosted; compensate in the upper range
					(a * 1.0 + b2 * 0.6 + c * 0.25) * env * 1.6 * (f / 220.0).powf(-0.6).min(1.0)
				}
				DRONE => {
					let (lp, _, _) = v.f1.run(s, 320.0, 0.8, sr);
					lp * env
				}
				_ => {
					// Keep the cutoff at least three harmonics above the fundamental: a fixed cutoff would reduce high notes to sines
					let cut = if v.inst == PAD { 1100.0f32.max(f * 2.5) } else { (1500.0 + 1800.0 * v.vel.min(1.0)).max(f * 3.5) };
					let (lp, _, _) = v.f1.run(s, cut, 0.6, sr);
					let (lp2, _, _) = v.f2.run(lp, cut * 1.4, 0.6, sr);
					lp2 * env
				}
			}
		}
		VIOLIN | CELLO => {
			// Bowed string (subtractive): band-limited saw = bowed-string spectrum; detuned voices = a section;
			// body resonances (about 280 Hz and 2.8 kHz); bow noise; attack like a bow starting (not a pluck); vibrato arrives late
			let cello = v.inst == CELLO;
			// A whole section is darker and smoother than one instrument; brightness changes only slightly with velocity, to keep 2.5-5 kHz from crowding other instruments
			// Vibrato: about +/-15-20 cents at 5-7 Hz per player (cellos slower), each with its own phase and rate, so the section shimmers
			// instead of the whole pitch wobbling together
			let (att, vd, vr, cut): (f32, f32, f32, f32) = if cello { (0.10, 0.0085, 5.2, 1700.0f32.max(f * 4.0)) } else { (0.08, 0.010, 5.9, (1900.0 + 700.0 * v.vel.min(1.0)).max(f * 4.0)) };
			let ramp = ((t - 0.2) / 0.5).clamp(0.0, 1.0);
			let mut s = 0.0;
			let nv = if lowq { 3 } else { 5 };   // low power: five players drop to three
			for k in 0..nv {
				let d = 1.0 + 0.0016 * (k as f32 - 2.0);
				let vib = 1.0 + vd * ramp * (t * vr * (1.0 + 0.045 * (k as f32 - 2.0)) * 2.0 * PI + v.ph[8 + k]).sin();
				let dtk = dt * d * vib;
				v.ph[k] = (v.ph[k] + dtk) % 1.0;
				s += saw(v.ph[k], dtk);
			}
			s /= nv as f32;
			let (lp, _, _) = v.f1.run(s, cut, 0.5, sr);
			let (_, body, _) = v.f2.run(lp, if cello { 220.0 } else { 280.0 }, 1.2, sr);
			let (_, bright, _) = v.f3.run(lp, if cello { 1600.0 } else { 2800.0 }, 1.5, sr);
			let bow = v.rng.next() * 0.03 * (0.4 + 0.6 * (-t * 8.0).exp());
			(lp * 0.8 + body * 0.4 + bright * 0.1 + bow * 0.6) * ar(t, att.min(v.dur * 0.5), v.dur, v.rel)
		}
		FLUTE => {
			// Flute vibrato: about +/-15 cents at 5 Hz
			let vib = 1.0 + 0.0085 * (t * 5.0 * 2.0 * PI + v.ph[8]).sin() * ((t - 0.15) / 0.4).clamp(0.0, 1.0);
			v.ph[0] = (v.ph[0] + dt * vib) % 1.0;
			v.ph[1] = (v.ph[1] + dt * 2.0 * vib) % 1.0;
			// Flute partials: 2nd and 3rd are clear in the low register (breathy warmth) and fade higher up, so it does not sound like an organ
			v.ph[2] = (v.ph[2] + dt * 3.0 * vib) % 1.0;
			let rich = (1.0 - (f - 262.0) / 1600.0).clamp(0.25, 1.0);
			let tone = fsin(v.ph[0]) + 0.42 * rich * fsin(v.ph[1]) + 0.16 * rich * fsin(v.ph[2]);
			let (_, breath, _) = v.f1.run(v.rng.next(), f * 2.0, 3.0, sr);
			let chiff = (-t * 30.0).exp() * 0.5 + 0.12;
			(tone + breath * chiff) * ar(t, 0.06, v.dur, v.rel)
		}
		BELL | BOX | CELESTA => {
			// Modal synthesis of metal bars and combs:
			// glockenspiel = free bar, partials 1 : 2.76 : 5.40 : 8.93 (Fletcher & Rossing 19), fundamental strongest, higher partials decay faster;
			// music box = comb tooth fixed at one end (cantilever), partials 1 : 6.27 : 17.55; celesta = bars over a wooden resonator that boosts the fundamental, weak and faster-decaying partials
			let (modes, adec): (&[(f32, f32, f32)], f32) = match v.inst {
				BELL => (&[(1.0, 1.0, 1.0), (2.76, 0.32, 2.6), (5.40, 0.12, 5.0), (8.93, 0.05, 8.0)], 0.9),
				BOX => (&[(1.0, 1.0, 1.0), (6.27, 0.28, 4.0), (17.55, 0.08, 10.0)], 2.2),
				_ => (&[(1.0, 1.0, 1.0), (2.76, 0.07, 3.0), (5.40, 0.025, 6.0)], 1.8),
			};
			let mut s = 0.0;
			for (k, &(r, a, dm)) in modes.iter().enumerate() {
				if f * r > sr * 0.45 {
					break;
				}
				v.ph[k] = (v.ph[k] + dt * r) % 1.0;
				s += fsin(v.ph[k]) * a * (-t * adec * dm).exp();
			}
			// Strike transient: a little mallet noise (clear on a hard glockenspiel mallet, almost none on felt celesta hammers)
			let click = if v.inst == CELESTA { 0.0 } else { v.rng.next() * (-t * 300.0).exp() * 0.15 };
			// Natural decay after the strike: fade over rel seconds once the note ends
			(s * 0.8 + click) * ar(t, 0.002, v.dur, v.rel)
		}
		PLUCK | EGUITAR => {
			let i = v.ks_pos;
			let j = (i + 1) % v.ks_len;
			let y = v.ks[i];
			let nv = (y + v.ks[j]) * 0.5 * v.ks_fb;
			let ap = v.ks_c * nv + v.ks_x1 - v.ks_c * v.ks_last;   // fractional-delay all-pass
			v.ks_x1 = nv;
			v.ks_last = ap;
			v.ks[i] = ap;
			v.ks_pos = j;
			let damper = if t < v.dur { 1.0 } else { (-(t - v.dur) * 25.0).exp() };
			if v.inst == EGUITAR {
				// Overdrive (tube-style soft clipping, harder with velocity) plus cabinet (12-inch speaker rolling off above about 4 kHz, low cut below 100 Hz)
				let drive = 2.5 + 4.0 * v.vel.min(1.0);
				let d = (y * drive).tanh() / drive.tanh();
				let (lp, _, _) = v.f1.run(d, 3800.0, 0.8, sr);
				let (lp2, _, _) = v.f2.run(lp, 5200.0, 0.6, sr);
				let (_, _, hp) = v.f3.run(lp2, 95.0, 0.7, sr);
				hp * damper * 0.8
			} else {
				y * damper
			}
		}
		ORGAN | ORGANF => {
			// Pipe organ: pipe level ignores key velocity (vel here only balances the orchestration); no vibrato, no swell within a phrase.
			// Stops = additive partial sets; stops differ by about 1 cent (real pipes never tune exactly; the slow beating keeps the organ alive);
			// speech: pipe-mouth chiff (band-passed noise at about 3x the fundamental, 30 ms) plus wind build-up (about 40 ms attack); flute stops chiff more
			let full = v.inst == ORGAN;
			let ranks: &[(f32, f32)] = if full {
				&[(1.0, 1.0), (2.0, 0.62), (3.0, 0.3), (4.0, 0.42), (6.0, 0.2), (8.0, 0.22), (5.0, 0.07)]
			} else {
				&[(1.0, 1.0), (2.0, 0.3), (3.0, 0.12), (5.0, 0.035)]
			};
			let nr = if lowq { ranks.len().min(4) } else { ranks.len() };
			let mut s = 0.0;
			let mut norm = 0.0;
			for (k, (r, a)) in ranks.iter().take(nr).enumerate() {
				let fk = f * r * (1.0 + if k == 0 { 0.0 } else { 0.0006 * (k as f32 - 3.5) });   // the fundamental pipe is the tuning reference
				if fk > sr * 0.45 {
					continue;
				}
				v.ph[k] = (v.ph[k] + fk / sr) % 1.0;
				// Higher stops have short pipes that speak 10-15 ms before the fundamental
				let sp = ((t - 0.004 * (6 - k.min(6)) as f32) / 0.035).clamp(0.0, 1.0);
				s += fsin(v.ph[k]) * a * sp;
				norm += a;
			}
			s /= norm.max(1.0) * 0.55;
			let (_, ch, _) = v.f1.run(v.rng.next(), (f * 3.0).min(9000.0), 3.0, sr);
			let chiff = ch * (-t * 34.0).exp() * if full { 0.35 } else { 0.6 };
			let wind = v.rng.next() * 0.006;
			(s + chiff + wind) * ar(t, 0.02, v.dur, v.rel)
		}
		VOICE | VOICET | VOICEI => {
			// Solo voice: glottal pulse (band-limited saw rolled off toward the top) -> three vowel formants plus a singer's formant (about 3 kHz, the ring that carries).
			// Soprano formant tuning: when the fundamental passes the vowel's first formant, the first formant follows it (Sundberg), so high notes stay full; vowels open toward "ah" up high.
			// Legato: glides from -> freq over glide seconds (smoothstep) without a new attack. Vibrato arrives late; a slow pitch drift keeps it human
			let (vf, vd, vdl, att, br): (f32, f32, f32, f32, f32) = match v.inst {
				VOICE => (5.6, 0.0145, 0.35, 0.07, 0.03),
				VOICET => (5.0, 0.0058, 0.3, 0.035, 0.035),
				_ => (4.6, 0.009, 0.3, 0.05, 0.03),
			};
			let mut fc = f;
			if v.glide > 0.0 && v.from > 20.0 && t < v.glide {
				let u = t / v.glide;
				let u = u * u * (3.0 - 2.0 * u);
				fc = f * (v.from / f).powf(1.0 - u);
			}
			let ramp = ((t - vdl) / 0.45).clamp(0.0, 1.0);
			v.amp[0] = v.amp[0] * 0.9996 + v.rng.next() * 0.0004;
			let vib = 1.0 + vd * ramp * (t * vf * 2.0 * PI + v.ph[8]).sin() + v.amp[0] * 0.08;
			let dtk = fc / sr * vib;
			v.ph[0] = (v.ph[0] + dtk) % 1.0;
			let src = saw(v.ph[0], dtk);
			// Glottal spectrum falls about 12 dB per octave: a saw (-6 dB/oct) through a one-pole low-pass
			let a_t = 1.0 - (-2.0 * PI * (fc * 1.5).max(500.0) / sr).exp();
			v.ks_x1 += (src - v.ks_x1) * a_t;
			let mut exc = v.ks_x1 * 0.65 + src * 0.35;
			if v.inst == VOICEI {
				// Period doubling (rasp): every other cycle is a little weaker
				v.ph[1] = (v.ph[1] + dtk * 0.5) % 1.0;
				exc *= if v.ph[1] < 0.5 { 1.0 } else { 0.72 };
			}
			let breath = v.rng.next() * br * (0.45 + 0.55 * (-t * 10.0).exp());
			exc += breath;
			let m = 12.0 * (fc / 440.0).log2() + 69.0;
			// Vowel: "oh" in the low range -> "ah" in the high range
			let (o, a): ([f32; 3], [f32; 3]) = match v.inst {
				VOICE => ([460.0, 820.0, 2830.0], [820.0, 1180.0, 2900.0]),
				VOICET => ([480.0, 860.0, 2600.0], [720.0, 1100.0, 2600.0]),
				_ => ([380.0, 720.0, 2350.0], [560.0, 900.0, 2350.0]),
			};
			let op = ((m - 62.0) / 16.0).clamp(0.0, 1.0);
			let f1v = o[0] + (a[0] - o[0]) * op;
			let f2v = o[1] + (a[1] - o[1]) * op;
			let f3v = o[2] + (a[2] - o[2]) * op;
			let f1 = f1v.max(fc);
			let f2 = f2v.max(f1 + 280.0);
			let (_, b1, _) = v.f1.run(exc, f1, 5.0, sr);
			let (_, b2, _) = v.f2.run(exc, f2, 7.0, sr);
			let (_, b3, _) = v.f3.run(exc, f3v, 9.0, sr);
			let sing = if v.inst == VOICE { 0.75 } else if v.inst == VOICET { 0.35 } else { 0.1 };
			let (_, b4, _) = v.f4.run(exc, 3050.0, 4.0, sr);
			let mut y = b1 * 1.0 + b2 * 0.55 + b3 * 0.22 + b4 * sing;
			if v.inst == VOICEI {
				y = (y * 3.2).tanh() * 0.6;
				v.ks_c += (y - v.ks_c) * 0.35;   // tame the harsh highs after the overdrive
				y = v.ks_c;
			}
			let at: f32 = if v.glide > 0.0 && v.from > 20.0 { 0.012 } else { att };
			y * ar(t, at.min(v.dur * 0.5), v.dur, v.rel) * 1.6 * (fc / 330.0).powf(-0.9).min(1.35)
		}
		TAMB => {
			// Tambourine: frame jingles (detuned metal modes at 7-9 kHz) plus high-passed noise; each hit varies pitch by +/-10% (a hand is never exact)
			if t < 0.0005 {
				v.ph[7] = 0.9 + 0.2 * (v.rng.next() * 0.5 + 0.5);
			}
			let pr = v.ph[7];
			let (_, _, hp) = v.f1.run(v.rng.next(), 6000.0 * pr, 0.7, sr);
			let mut s = hp * (-t * 26.0).exp() * 0.55;
			// Paired jingles: two close modes per pair beat against each other (the metallic shimmer), without random AM (which would spread noise into the lows)
			for (k, fk) in [6900.0f32, 7040.0, 8150.0, 8330.0, 9600.0].iter().enumerate() {
				let fq = (fk * pr).min(sr * 0.45);
				v.ph[k] = (v.ph[k] + fq / sr) % 1.0;
				s += fsin(v.ph[k]) * (-t * (13.0 + 2.0 * k as f32)).exp() * 0.08;
			}
			s * if t > 0.35 { 0.0 } else { 1.0 }
		}
		BASS => {
			v.ph[0] = (v.ph[0] + dt) % 1.0;
			v.ph[1] = (v.ph[1] + dt) % 1.0;
			// Phone speakers give almost nothing below 400 Hz: keep the cutoff at least at the 4th harmonic
			// and add upper harmonics, so the ear restores the pitch from them when the speaker cannot play the fundamental (missing fundamental).
			// In the 65-165 Hz range the 2nd and 3rd harmonics are still below 400 Hz, so add up to the 4th-6th (about 260-990 Hz, the usable band of a phone speaker)
			let mut hs = 0.0;
			for (k, a) in [(2usize, 0.26f32), (3, 0.2), (4, 0.15), (5, 0.1), (6, 0.07)].iter() {
				v.ph[*k] = (v.ph[*k] + dt * *k as f32) % 1.0;
				hs += fsin(v.ph[*k]) * a;
			}
			let s = fsin(v.ph[0]) * 0.8 + saw(v.ph[1], dt) * 0.35 + hs * (1.1 + 0.4 * (-t * 6.0).exp());
			let cut = (300.0 + 900.0 * (-t * 9.0).exp()).max(f * 7.0);
			let (lp, _, _) = v.f1.run(s, cut, 0.9, sr);
			lp * ar(t, 0.006, v.dur, v.rel) * (0.75 + 0.25 * (-t * 2.0).exp())
		}
		OBOE | CLARINET | BASSOON => {
			// Reeds: oboe = narrow pulse (bright, nasal, formant about 1.1 kHz); bassoon = narrower pulse with a low formant (about 480 Hz);
			// clarinet = near square (a cylindrical bore has odd harmonics only), but even harmonics are about 30 dB down in the low register and rise toward the clarion register.
			// Pulse edges are band-limited with polyBLEP to avoid aliasing. Classical clarinet without vibrato; oboe and bassoon with light vibrato
			let (duty, form, q, cut0, vd) = match v.inst {
				OBOE => (0.22, 1150.0, 2.2, 3200.0f32.max(f * 5.0), 0.0045),
				CLARINET => (0.485 - 0.045 * ((f - 300.0) / 700.0).clamp(0.0, 1.0), 1500.0, 1.0, 2000.0f32.max(f * 4.0), 0.0),
				_ => (0.18, 480.0, 1.8, 1400.0f32.max(f * 3.5), 0.004),
			};
			let vib = 1.0 + vd * (t * 5.0 * 2.0 * PI + v.ph[8]).sin() * ((t - 0.25) / 0.5).clamp(0.0, 1.0);
			let dtv = dt * vib;
			v.ph[0] = (v.ph[0] + dtv) % 1.0;
			let mut p = if v.ph[0] < duty { 1.0 } else { 0.0 };
			p += 0.5 * poly_blep(v.ph[0], dtv);
			p -= 0.5 * poly_blep((v.ph[0] + 1.0 - duty) % 1.0, dtv);
			let raw = (p - duty) * 1.6;
			// Louder playing is brighter (the reed vibrates harder, more upper harmonics)
			let cut = cut0 * (0.75 + 0.5 * v.vel.min(1.0));
			let (lp, _, _) = v.f1.run(raw, cut, 0.6, sr);
			let (_, f1b, _) = v.f2.run(lp, form, q, sr);
			let breath = v.rng.next() * 0.02 * (-t * 10.0).exp();
			(lp * 0.6 + f1b * 0.5 + breath) * ar(t, 0.05, v.dur, v.rel) * 0.8
		}
		ACCORDION => {
			// Accordion: free reed = narrow pulse (bright, nasal); two ranks detuned by about +/-7 cents (the musette wobble comes from their beating),
			// plus a rank an octave lower to thicken the middle register; formants about 900 Hz and 2.4 kHz; bellows: attack plus slight breathing within a phrase
			let det = 0.004;
			let mut s = 0.0;
			// Narrow reed pulses (a free reed's spectrum is close to a saw, rich in harmonics); the low-octave rank is only added from C4 up
			// so it does not blur with the cellos below
			let low = if f >= 262.0 { 0.3f32 } else { 0.0 };
			for (k, (r, a, duty)) in [(1.0 - det, 0.5f32, 0.16f32), (1.0 + det, 0.5, 0.19), (0.5, low, 0.3)].iter().enumerate() {
				let dk = dt * r;
				v.ph[k] = (v.ph[k] + dk) % 1.0;
				let mut pw = if v.ph[k] < *duty { 1.0 } else { 0.0 };
				pw += 0.5 * poly_blep(v.ph[k], dk);
				pw -= 0.5 * poly_blep((v.ph[k] + 1.0 - duty) % 1.0, dk);
				s += (pw - duty) * a;
			}
			let cut = 4800.0f32.max(f * 8.0) * (0.7 + 0.5 * v.vel.min(1.0));
			let (lp, _, _) = v.f1.run(s, cut, 0.6, sr);
			let (_, fa, _) = v.f2.run(lp, 900.0, 2.0, sr);
			let (_, fb, _) = v.f3.run(lp, 2400.0, 3.0, sr);
			let bellows = 1.0 + 0.06 * (t * 1.7 * 2.0 * PI + v.ph[9]).sin() * ((t - 0.2) / 0.4).clamp(0.0, 1.0);
			// Attack: the reed sounds as soon as the bellows push (about 15-40 ms), faster for short notes, so fast sixteenths stay crisp
			let wa = if f < 500.0 { 0.3 } else { 0.12 };   // the 900 Hz formant sits below the fundamental in the high range and would only darken the tone
			(lp * 0.65 + fa * wa + fb * 0.4) * ar(t, (0.25 * v.dur).clamp(0.012, 0.04), v.dur, v.rel) * bellows * 0.85
		}
		TIMP => {
			// Timpani: membrane modes (1, 1.5, 1.99, 2.44, inharmonic), mallet noise, long decay; a long dur is a roll (fast repeated strokes)
			let roll = v.dur > 0.6;
			let hit_t = if roll { t % 0.065 } else { t };
			let env_hit = (-hit_t * 3.5).exp() * if roll { 0.55 } else { 1.0 };
			let mut s = 0.0;
			for (k, (r, a)) in [(1.0f32, 1.0f32), (1.5, 0.5), (1.99, 0.32), (2.44, 0.18)].iter().enumerate() {
				v.ph[k] = (v.ph[k] + dt * r) % 1.0;
				s += fsin(v.ph[k]) * a * (-t * (0.9 + k as f32 * 1.4)).exp();
			}
			let mallet = v.rng.next() * (-hit_t * 60.0).exp() * 0.4;
			let (lp, _, _) = v.f1.run(mallet, 900.0, 0.7, sr);
			// The principal (1,1) mode of a timpani rings for seconds (Fletcher & Rossing 18: T60 about 2-4 s)
			let tail = if roll { 1.0 } else { (-t * 0.5).exp() };
			(s * 0.6 * tail + lp) * (0.6 + 0.8 * env_hit) * ar(t, 0.003, v.dur.max(0.2), v.rel)
		}
		HORN => {
			// French horn: bell facing back, round and warm; saw low-passed around 900 Hz, slow attack, brighter only when played loud
			let mut s = 0.0;
			for k in 0..2 {
				let dtk = dt * (1.0 + 0.002 * k as f32);
				v.ph[k] = (v.ph[k] + dtk) % 1.0;
				s += saw(v.ph[k], dtk);
			}
			let cut = (650.0 + 700.0 * v.vel.min(1.0) + if t < 0.12 { 300.0 * t / 0.12 } else { 300.0 }).max(f * 3.0);
			let (lp, _, _) = v.f1.run(s * 0.5, cut, 0.7, sr);
			let (lp2, _, _) = v.f2.run(lp, cut * 1.3, 0.7, sr);
			lp2 * ar(t, 0.09, v.dur, v.rel) * 1.4
		}
		BRASS => {
			let mut s = 0.0;
			for k in 0..2 {
				let dtk = dt * (1.0 + 0.003 * k as f32);
				v.ph[k] = (v.ph[k] + dtk) % 1.0;
				s += saw(v.ph[k], dtk);
			}
			let cut = ((if t < 0.08 { 500.0 + 2100.0 * t / 0.08 } else { 1400.0 + 1200.0 * (-(t - 0.08) * 6.0).exp() }) * (0.75 + 0.5 * v.vel.min(1.0))).max(f * if t < 0.08 { 2.0 } else { 3.5 });   // louder is brighter (most obvious in brass)
			let (lp, _, _) = v.f1.run(s * 0.5, cut, 1.2, sr);
			lp * ar(t, 0.04, v.dur, v.rel)
		}
		SQUARE => {
			v.ph[0] = (v.ph[0] + dt) % 1.0;
			let s = pulse(v.ph[0], dt);
			let (lp, _, _) = v.f1.run(s, 2200.0, 0.7, sr);
			lp * ar(t, 0.006, v.dur, v.rel) * 0.6
		}
		PULSE => {
			// 8-bit narrow pulse: 25% width with slow modulation (alive, not static); fast attack, settles to 90%, slightly softer up high
			v.ph[0] = (v.ph[0] + dt) % 1.0;
			v.ph[1] = (v.ph[1] + 5.2 / sr) % 1.0;
			let d = 0.25 + 0.05 * fsin(v.ph[1]);
			let s = pulse_d(v.ph[0], dt, d);
			let (lp, _, _) = v.f1.run(s, (f * 6.0).max(2400.0).min(7000.0), 0.7, sr);
			lp * ar(t, 0.003, v.dur, v.rel) * (0.82 + 0.18 * (-t * 7.0).exp())
		}
		EPIANO => {
			// FM electric piano: carrier = fundamental, modulator = 1x (tine) plus a short 14x hammer bark; the index decays over time (bright attack, round tail) and grows with velocity
			v.ph[0] = (v.ph[0] + dt) % 1.0;
			v.ph[1] = (v.ph[1] + dt) % 1.0;
			v.ph[2] = (v.ph[2] + dt * 14.0) % 1.0;
			let idx = (0.5 + 1.9 * v.vel.min(1.0)) * (-t * 3.4).exp() + 0.12;
			let bark = fsin(v.ph[2]) * (-t * 55.0).exp() * 0.5;
			let m = fsin(v.ph[1]) * idx + bark;
			let s = fsin((v.ph[0] + m * 0.16).rem_euclid(1.0));
			let dec = (-t * (1.5 + f / 900.0)).exp();
			s * dec * ar(t, 0.002, v.dur, v.rel)
		}
		SAW => {
			// Supersaw: five slightly detuned band-limited saws plus a filter sweep (bright attack settling darker); 2nd and 3rd harmonics carry the pitch on phone speakers
			let det = [-0.0095f32, -0.0036, 0.0, 0.0036, 0.0095];
			let mut s = 0.0;
			for k in 0..5 {
				let inc = dt * (1.0 + det[k]);
				v.ph[k] = (v.ph[k] + inc) % 1.0;
				s += saw(v.ph[k], inc);
			}
			let cut = ((700.0 + 4200.0 * (-t * 8.0).exp()) * (0.55 + 0.45 * v.vel.min(1.0))).max(f * 3.0).min(9000.0);
			let (lp, _, _) = v.f1.run(s * 0.32, cut, 0.8, sr);
			lp * ar(t, 0.012, v.dur, v.rel)
		}
		SUB => {
			// Sub bass: a small pitch drop on the attack (thump), sine through soft clipping for harmonics; phone speakers give almost nothing below 400 Hz,
			// so harmonics 2-6 (about 260-990 Hz) are added too (same approach as BASS: the ear restores the pitch from the harmonics)
			let fk = f * (1.0 + 0.45 * (-t * 38.0).exp());
			v.ph[0] = (v.ph[0] + fk / sr) % 1.0;
			let mut hs = 0.0;
			for (k, a) in [(2usize, 0.3f32), (3, 0.24), (4, 0.17), (5, 0.11), (6, 0.07)].iter() {
				v.ph[*k] = (v.ph[*k] + dt * *k as f32) % 1.0;
				hs += fsin(v.ph[*k]) * a;
			}
			let s = (fsin(v.ph[0]) * 2.2).tanh() * 0.5 + hs * (0.9 + 0.5 * (-t * 7.0).exp());
			let (lp, _, _) = v.f1.run(s, (f * 7.0).max(900.0), 0.8, sr);
			lp * ar(t, 0.004, v.dur, v.rel) * (0.82 + 0.18 * (-t * 3.0).exp())
		}
		SYNPLUCK => {
			// Analog-style pluck: saw plus resonant low-pass with a fast filter envelope; arpeggios and off-beat chords
			v.ph[0] = (v.ph[0] + dt) % 1.0;
			v.ph[1] = (v.ph[1] + dt * 1.004) % 1.0;
			let s = saw(v.ph[0], dt) * 0.6 + saw(v.ph[1], dt * 1.004) * 0.4;
			let cut = ((350.0 + 5200.0 * (-t * 15.0).exp()) * (0.6 + 0.4 * v.vel.min(1.0))).max(f * 2.0);
			let (lp, _, _) = v.f1.run(s, cut.min(9000.0), 2.0, sr);
			lp * (-t * 5.5).exp() * ar(t, 0.002, v.dur.max(0.2), v.rel)
		}
		CLAP => {
			let (_, bp, _) = v.f1.run(v.rng.next(), 1250.0, 1.0, sr);
			let mut e = 0.0;
			for off in [0.0f32, 0.011, 0.022].iter() {
				if t >= *off {
					e += (-(t - *off) * 190.0).exp() * 0.5;
				}
			}
			e += (-t * 26.0).exp() * 0.28;
			bp * e * if t > 0.3 { 0.0 } else { 1.0 }
		}
		TICK => {
			v.ph[0] = (v.ph[0] + 1850.0 / sr) % 1.0;
			let (_, _, hp) = v.f1.run(v.rng.next(), 4500.0, 0.7, sr);
			(fsin(v.ph[0]) * (-t * 150.0).exp() * 0.8 + hp * (-t * 420.0).exp() * 0.45) * if t > 0.08 { 0.0 } else { 1.0 }
		}
		KICK => {
			let fk = 40.0 + 80.0 * (-t * 22.0).exp();
			v.ph[0] = (v.ph[0] + fk / sr) % 1.0;
			// Beater on skin, the click and the knock: a band-passed noise click around 2.5 kHz plus a fast 500 -> 280 Hz skin tone, so the kick's beat survives phone speakers that cannot play below 400 Hz
			let (_, cl, _) = v.f1.run(v.rng.next(), 2500.0, 1.2, sr);
			let click = cl * (-t * 220.0).exp() * 0.5;
			let fb = 280.0 + 220.0 * (-t * 45.0).exp();
			v.ph[1] = (v.ph[1] + fb / sr) % 1.0;
			let knock = fsin(v.ph[1]) * (-t * 30.0).exp() * 0.4;
			(fsin(v.ph[0]) * (-t * 11.0).exp() + click + knock) * if t > 0.45 { 0.0 } else { 1.0 }
		}
		SNARE => {
			let (_, n, _) = v.f1.run(v.rng.next(), 1900.0, 0.8, sr);
			v.ph[0] = (v.ph[0] + 190.0 / sr) % 1.0;
			n * (-t * 17.0).exp() * 0.9 + fsin(v.ph[0]) * (-t * 32.0).exp() * 0.45
		}
		HAT => {
			let (_, _, hp) = v.f1.run(v.rng.next(), 7500.0, 0.7, sr);
			hp * (-t * 65.0).exp() * 0.5
		}
		TOM => {
			let fk = 50.0 + 35.0 * (-t * 7.0).exp();
			v.ph[0] = (v.ph[0] + fk / sr) % 1.0;
			fsin(v.ph[0]) * (-t * 6.0).exp()
		}
		_ => 0.0,
	};
	v.t += 1.0 / sr;
	out * v.vel * gain_of(v.inst)
}

/// Per-instrument loudness correction (measured offline: similar RMS at the same velocity)
fn gain_of(inst: u32) -> f32 {
	match inst {
		PIANO => 1.15,
		STRINGS => 1.0,
		PAD => 1.25,
		CHOIR => 0.45,
		FLUTE => 0.5,
		BELL => 0.73,
		BOX => 1.02,
		PLUCK => 0.65,   // recalibrated for the triangle pluck excitation
		OBOE => 0.81,
		BASSOON => 0.78,
		TIMP => 0.83,
		CELESTA => 0.88,
		BASS => 0.65,
		DRONE => 1.0,
		BRASS => 0.8,
		SQUARE => 0.55,
		ACCORDION => 1.3,
		ORGAN => 0.575,
		ORGANF => 0.39,
		VOICE => 0.32,
		VOICET => 0.28,
		VOICEI => 0.42,
		EGUITAR => 0.5,
		TAMB => 0.55,
		PULSE => 0.55,
		EPIANO => 1.0,
		SAW => 0.8,
		SUB => 0.6,
		SYNPLUCK => 1.0,
		CLAP => 1.4,
		TICK => 0.7,
		_ => 1.0,
	}
}

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn render(frame0: f64, n: u32) -> *const f32 {
	let s = synth();
	let n = (n as usize).min(MAX_BLOCK);
	let sr = s.sr;
	for x in s.out.iter_mut().take(n * 4) {
		*x = 0.0;
	}
	// Notes starting in this block (sample accurate)
	let end = frame0 + n as f64;
	let mut i = 0;
	while i < s.pending.len() {
		if s.pending[i].start < end {
			let p = s.pending.swap_remove(i);
			let mut p2 = p;
			if p2.start < frame0 - sr as f64 * 0.25 {
				continue;   // drop notes that arrive too late (e.g. a tab just returned) instead of bursting them out
			}
			if p2.start < frame0 {
				p2.start = frame0;
			}
			start_voice(s, &p2);
		} else {
			i += 1;
		}
	}
	for x in s.send.iter_mut() {
		*x = 0.0;
	}
	let lowq = s.quality == 0;
	for v in s.voices.iter_mut() {
		if !v.on {
			continue;
		}
		let off = if v.start > frame0 { (v.start - frame0) as usize } else { 0 };
		let pan = v.pan * s.width;
		let l = (0.5 - pan * 0.5).sqrt();
		let r = (0.5 + pan * 0.5).sqrt();
		let sd = send_of(v.inst);
		let b = v.bus;
		// Binaural (headphones): the far ear hears up to 0.66 ms later (head width) and duller (one-pole low-pass, darker toward the side)
		let binaural = s.space == 1 && pan.abs() > 0.02;
		let itd = ((pan.abs() * 0.00066 * sr) as usize).min(63);
		let cut = 20000.0 - 16500.0 * pan.abs();
		let a_lp = 1.0 - (-2.0 * PI * cut / sr).exp();
		for k in off..n {
			let x = voice_sample(v, sr, lowq);
			if binaural {
				v.ring[v.rpos & 63] = x;
				let far = v.ring[(v.rpos + 64 - itd) & 63];
				v.rpos = v.rpos.wrapping_add(1);
				v.shadow += (far - v.shadow) * a_lp;
				let near_g = 0.5 + 0.5 * pan.abs();
				let far_g = 1.0 - 0.45 * pan.abs();
				let (lx, rx) = if pan > 0.0 { (v.shadow * far_g, x * near_g) } else { (x * near_g, v.shadow * far_g) };
				s.out[b * 2 * n + k] += lx * 0.85;
				s.out[b * 2 * n + n + k] += rx * 0.85;
			} else {
				s.out[b * 2 * n + k] += x * l;
				s.out[b * 2 * n + n + k] += x * r;
			}
			s.send[b * n + k] += x * sd;
			if !v.on {
				break;
			}
		}
	}
	for b in 0..2 {
		for k in 0..n {
			let (rl, rr) = s.rev[b].run(s.send[b * n + k] * 0.35 * s.wet, 0.86, 0.32);
			let l = s.out[b * 2 * n + k] + rl;
			let r = s.out[b * 2 * n + n + k] + rr;
			// Soft limiter: stacked voices do not clip
			s.out[b * 2 * n + k] = l / (1.0 + l.abs() * 0.3);
			s.out[b * 2 * n + n + k] = r / (1.0 + r.abs() * 0.3);
		}
	}
	s.out.as_ptr()
}
