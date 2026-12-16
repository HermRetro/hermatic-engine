use serde::Deserialize;
use std::f32::consts::{FRAC_PI_4, TAU};

#[derive(Clone, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Command {
    Note(Note),
    Mix {
        music: f32,
        effects: f32,
        ambience: f32,
        beds: [Bed; 3],
    },
    Stop,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Bus {
    Music,
    Effects,
    Ambience,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Wave {
    Sine,
    Triangle,
    Square,
    Sawtooth,
    Noise,
}

#[derive(Clone, Deserialize)]
pub struct Note {
    wave: Wave,
    bus: Bus,
    hz: f32,
    to: f32,
    duration: f32,
    attack: f32,
    delay: f32,
    #[serde(rename = "scoreAt")]
    score_at: Option<f64>,
    gain: f32,
    pan: f32,
    cutoff: f32,
}

#[derive(Clone, Deserialize)]
pub struct Bed {
    pub(super) gain: f32,
    pan: f32,
    cutoff: f32,
}

fn stereo(gain: f32, pan: f32) -> [f32; 2] {
    let gain = gain.clamp(0., 1.);
    let (right, left) = ((pan.clamp(-1., 1.) + 1.) * FRAC_PI_4).sin_cos();
    [left * gain, right * gain]
}

fn low_pass(hz: f32, rate: f32) -> f32 {
    1. - (-TAU * hz.clamp(20., 20000.) / rate).exp()
}

fn noise(seed: &mut u32) -> f32 {
    *seed ^= *seed << 13;
    *seed ^= *seed >> 17;
    *seed ^= *seed << 5;
    *seed as f32 / (u32::MAX as f32 * 0.5) - 1.
}

// Ramps are per sample, so device block size doesn't determine fade speed.
#[derive(Default, Clone, Copy)]
struct Level {
    current: f32,
    target: f32,
}

impl Level {
    const FULL: Self = Self {
        current: 1.,
        target: 1.,
    };

    fn advance(&mut self, speed: f32) -> f32 {
        self.current += (self.target - self.current) * speed;
        self.current
    }
}

#[derive(Default, Clone, Copy)]
struct Ambience {
    left: Level,
    right: Level,
    filter: Level,
    stage: f32,
    sample: f32,
}

struct Voice {
    wave: Wave,
    bus: Bus,
    age: i32,
    length: i32,
    attack: i32,
    phase: f32,
    frequency: f32,
    glide: f32,
    volume: [f32; 2],
    filter: f32,
    stage: f32,
    sample: f32,
}

impl Voice {
    fn new(note: Note, rate: f32) -> Self {
        let length = (note.duration.clamp(0.01, 8.) * rate) as i32;
        let pitch = |hz: f32| (hz / rate).clamp(0., 0.45);
        let frequency = pitch(note.hz);
        Self {
            wave: note.wave,
            bus: note.bus,
            age: -(note.delay.clamp(0., 2.) * rate) as i32,
            length,
            attack: ((note.attack * rate) as i32).clamp(1, length - 1),
            phase: 0.,
            frequency,
            glide: (pitch(note.to) - frequency) / length as f32,
            volume: stereo(note.gain, note.pan),
            filter: low_pass(note.cutoff, rate),
            stage: 0.,
            sample: 0.,
        }
    }

    fn next(&mut self, seed: &mut u32) -> f32 {
        let age = self.age;
        self.age += 1;
        if age < 0 {
            return 0.;
        }
        let envelope = if age < self.attack {
            age as f32 / self.attack as f32
        } else {
            (self.length - age) as f32 / (self.length - self.attack) as f32
        };
        let phase = self.phase;
        let value = match self.wave {
            Wave::Sine => (phase * TAU).sin(),
            Wave::Triangle => 1. - 4. * (phase - 0.5).abs(),
            Wave::Square => {
                if phase < 0.5 {
                    1.
                } else {
                    -1.
                }
            }
            Wave::Sawtooth => phase * 2. - 1.,
            Wave::Noise => noise(seed),
        };
        self.phase = (phase + self.frequency).fract();
        self.frequency += self.glide;
        // Two poles give the same 12 dB/octave slope as Web Audio.
        self.stage += self.filter * (value - self.stage);
        self.sample += self.filter * (self.stage - self.sample);
        self.sample * envelope
    }
}

pub struct Mixer {
    rate: f32,
    seed: u32,
    speed: f32,
    music: Level,
    effects: Level,
    ambience: Level,
    initialized: bool,
    frame: u64,
    score_origin: Option<f64>,
    bed_frames: u32,
    beds: [Ambience; 3],
    voices: Vec<Voice>,
}

impl Mixer {
    pub fn new(rate: f32) -> Self {
        Self {
            rate,
            seed: 73499,
            speed: 1. / (0.06 * rate),
            music: Level::FULL,
            effects: Level::FULL,
            ambience: Level::FULL,
            initialized: false,
            frame: 0,
            score_origin: None,
            bed_frames: 0,
            beds: [Ambience::default(); 3],
            voices: Vec::with_capacity(32),
        }
    }

    pub fn apply(&mut self, command: Command) {
        match command {
            Command::Note(mut note) => {
                if let (Bus::Music, Some(at)) = (&note.bus, note.score_at) {
                    // Anchor the score to rendered samples, correcting for the
                    // callback block in which each command happened to arrive.
                    let now = self.frame as f64 / self.rate as f64;
                    let origin = now + note.delay as f64 - at;
                    let anchor = self.score_origin.get_or_insert(origin);
                    if (*anchor - origin).abs() > 0.1 {
                        *anchor = origin; // resume after a long frame or suspension
                    }
                    note.delay = (at + *anchor - now) as f32;
                }
                if self.voices.len() == 32 {
                    self.voices.remove(0);
                }
                self.voices.push(Voice::new(note, self.rate));
            }
            Command::Mix {
                music,
                effects,
                ambience,
                beds,
            } => {
                for (level, value) in [
                    (&mut self.music, music),
                    (&mut self.effects, effects),
                    (&mut self.ambience, ambience),
                ] {
                    level.target = value.clamp(0., 1.);
                    if !self.initialized {
                        level.current = level.target;
                    }
                }
                self.initialized = true;
                self.bed_frames = (0.6 * self.rate) as u32;
                for (bed, target) in self.beds.iter_mut().zip(beds) {
                    [bed.left.target, bed.right.target] = stereo(target.gain, target.pan);
                    bed.filter.target = low_pass(target.cutoff, self.rate);
                }
            }
            Command::Stop => {
                self.voices.clear();
                self.music = Level::FULL;
                self.effects = Level::FULL;
                self.ambience = Level::FULL;
                self.initialized = false;
                self.score_origin = None;
                self.bed_frames = 0;
                self.beds = [Ambience::default(); 3];
            }
        }
    }

    pub fn next(&mut self) -> [f32; 2] {
        self.frame += 1;
        if self.bed_frames > 0 {
            self.bed_frames -= 1;
            if self.bed_frames == 0 {
                for bed in &mut self.beds {
                    bed.left.target = 0.;
                    bed.right.target = 0.;
                }
            }
        }
        let mut left = 0.;
        let mut right = 0.;
        let music = self.music.advance(self.speed);
        let effects = self.effects.advance(self.speed);
        let ambience = self.ambience.advance(self.speed);
        for bed in &mut self.beds {
            if bed.left.target + bed.right.target == 0.
                && bed.left.current + bed.right.current < 1e-6
            {
                continue;
            }
            let filter = bed.filter.advance(self.speed);
            bed.stage += filter * (noise(&mut self.seed) - bed.stage);
            bed.sample += filter * (bed.stage - bed.sample);
            left += bed.sample * bed.left.advance(self.speed) * ambience;
            right += bed.sample * bed.right.advance(self.speed) * ambience;
        }
        self.voices.retain_mut(|voice| {
            let sample = voice.next(&mut self.seed)
                * match voice.bus {
                    Bus::Music => music,
                    Bus::Effects => effects,
                    Bus::Ambience => ambience,
                };
            left += sample * voice.volume[0];
            right += sample * voice.volume[1];
            voice.age < voice.length
        });
        [left.clamp(-1., 1.), right.clamp(-1., 1.)]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOTE: &str = r#"{"type":"note","wave":"triangle","bus":"effects","hz":440,
        "to":220,"duration":0.1,"attack":0.01,"delay":0.05,"gain":0.5,"pan":-1,"cutoff":1600}"#;
    const MIX: &str = r#"{"type":"mix","music":1,"effects":0,"ambience":1,"beds":[
        {"pan":0,"gain":0,"cutoff":300},{"pan":0,"gain":0,"cutoff":10000},
        {"pan":1,"gain":0.2,"cutoff":1650}]}"#;

    #[test]
    fn delayed_voice_pans_and_releases_at_the_device_rate() {
        for rate in [44100, 48000] {
            let mut mixer = Mixer::new(rate as f32);
            mixer.apply(serde_json::from_str(NOTE).unwrap());
            for _ in 0..rate / 20 {
                assert_eq!(mixer.next(), [0., 0.]);
            }
            let mut peak = 0_f32;
            for _ in 0..rate / 10 {
                let [left, right] = mixer.next();
                assert_eq!(right, 0.);
                peak = peak.max(left.abs());
            }
            assert!(peak > 0.2 && peak <= 0.5);
            assert!(mixer.voices.is_empty());
        }
    }

    #[test]
    fn muted_effects_do_not_mute_water_and_stop_clears_both() {
        let mut mixer = Mixer::new(48000.);
        mixer.apply(serde_json::from_str(MIX).unwrap());
        mixer.apply(serde_json::from_str(NOTE).unwrap());
        let mut energy = 0.;
        for _ in 0..4000 {
            let [left, right] = mixer.next();
            assert!(left.abs() < 1e-6);
            energy += right * right;
        }
        assert!(energy > 0.01);
        mixer.apply(serde_json::from_str(r#"{"type":"stop"}"#).unwrap());
        assert_eq!(mixer.next(), [0., 0.]);
        assert!(mixer.voices.is_empty());
        assert_eq!(mixer.effects.current, 1.);
    }

    #[test]
    fn reconnect_preserves_muting_without_replaying_weather_or_old_notes() {
        let inbox = crate::Inbox::new();
        let mut mixer = Mixer::new(48000.);
        inbox.push(serde_json::from_str(MIX).unwrap());
        inbox.drain(&mut mixer, std::time::Instant::now(), true);
        inbox.push(serde_json::from_str(NOTE).unwrap());
        let mut replacement = Mixer::new(48000.);
        let later = std::time::Instant::now() + std::time::Duration::from_secs(1);
        inbox.drain(&mut replacement, later, true);
        assert_eq!(replacement.effects.current, 0.);
        assert_eq!(replacement.beds[2].right.target, 0.);
        assert!(replacement.voices.is_empty());
        inbox.push(Command::Stop);
        inbox.drain(&mut replacement, later, false);
        assert!(inbox.mix.is_empty());
    }

    #[test]
    fn score_uses_rendered_frames_and_resets_on_stop() {
        let mut mixer = Mixer::new(48000.);
        let music = |at, delay| {
            let Command::Note(mut note) = serde_json::from_str(NOTE).unwrap() else {
                unreachable!()
            };
            note.bus = Bus::Music;
            note.score_at = Some(at);
            note.delay = delay;
            Command::Note(note)
        };
        mixer.apply(music(0., 0.));
        for _ in 0..9600 {
            mixer.next();
        }
        mixer.apply(music(0.25, 0.044));
        assert_eq!(mixer.voices.last().unwrap().age, -2400);
        mixer.apply(Command::Stop);
        mixer.apply(music(0., 0.));
        assert_eq!(mixer.voices[0].age, 0);
    }

    #[test]
    fn unrefreshed_weather_fades_and_can_resume() {
        let mut mixer = Mixer::new(48000.);
        mixer.apply(serde_json::from_str(MIX).unwrap());
        for _ in 0..48000 {
            mixer.next();
        }
        assert!(mixer.beds[2].right.current < 0.001);
        mixer.apply(serde_json::from_str(MIX).unwrap());
        assert!(mixer.beds[2].right.target > 0.1);
    }

    #[test]
    fn a_burst_never_grows_the_voice_pool_or_clips_the_device() {
        let mut mixer = Mixer::new(48000.);
        let capacity = mixer.voices.capacity();
        for _ in 0..256 {
            mixer.apply(serde_json::from_str(NOTE).unwrap());
        }
        assert_eq!(mixer.voices.len(), 32);
        assert_eq!(mixer.voices.capacity(), capacity);
        for _ in 0..6000 {
            assert!(mixer.next().iter().all(|v| v.abs() <= 1.));
        }
    }
}
