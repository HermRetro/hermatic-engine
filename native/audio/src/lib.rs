//! Optional output for engine/core/soundscape.js. Only the game thread parses JSON.
mod mixer;

use cpal::{
    traits::{DeviceTrait, HostTrait, StreamTrait},
    FromSample, SampleFormat, SizedSample, SupportedBufferSize,
};
use crossbeam_queue::ArrayQueue;
use mixer::{Command, Mixer};
use std::{
    sync::{mpsc, Arc},
    thread,
    time::{Duration, Instant},
};

struct Inbox {
    pending: ArrayQueue<(Instant, Command)>,
    // The soundscape suppresses unchanged mixes. Remember the last one consumed
    // by the device so even a static scene survives a stream replacement.
    mix: ArrayQueue<(Instant, Command)>,
}

impl Inbox {
    fn new() -> Self {
        Self {
            pending: ArrayQueue::new(128),
            mix: ArrayQueue::new(1),
        }
    }

    fn push(&self, command: Command) {
        let entry = (Instant::now(), command);
        if matches!(entry.1, Command::Note(_)) {
            let _ = self.pending.push(entry);
        } else {
            self.pending.force_push(entry);
        }
    }

    fn drain(&self, mixer: &mut Mixer, now: Instant, first: bool) {
        // Only the first block of a replacement stream needs the prior mix.
        let restore = if first { self.mix.pop() } else { None };
        // Bound work even if a producer floods the bridge.
        let pending = std::iter::from_fn(|| self.pending.pop()).take(self.pending.capacity());
        for (sent, mut command) in restore.into_iter().chain(pending) {
            let age = now.duration_since(sent);
            match &mut command {
                Command::Mix { beds, .. } => {
                    // Preserve bus levels but do not restart stale weather.
                    if age > Duration::from_millis(600) {
                        for bed in beds {
                            bed.gain = 0.;
                        }
                    }
                    self.mix.force_push((sent, command.clone()));
                }
                Command::Stop => {
                    self.mix.pop();
                }
                Command::Note(_) if age > Duration::from_millis(250) => continue,
                Command::Note(_) => {}
            }
            mixer.apply(command);
        }
    }
}

enum Event {
    Lost,
    Shutdown,
}

struct Output {
    inbox: Arc<Inbox>,
    events: mpsc::Sender<Event>,
}

impl Drop for Output {
    fn drop(&mut self) {
        let _ = self.events.send(Event::Shutdown);
    }
}

#[derive(Default)]
pub struct Audio {
    output: Option<Output>,
}

impl Audio {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn play(&mut self, json: &str) {
        if json.len() > 1024 {
            return;
        }
        let Ok(command) = serde_json::from_str::<Command>(json) else {
            return;
        };
        if let Some(output) = &self.output {
            output.inbox.push(command);
        } else if !matches!(command, Command::Stop) {
            let inbox = Arc::new(Inbox::new());
            inbox.push(command);
            let (events, receiver) = mpsc::channel();
            let output = Output {
                inbox: inbox.clone(),
                events: events.clone(),
            };
            if thread::Builder::new()
                .name("hermatic-audio".into())
                .spawn(move || run(receiver, || open(&inbox, &events)))
                .is_ok()
            {
                self.output = Some(output);
            }
        }
    }
}

const FIRST_RETRY: Duration = Duration::from_millis(250);
const MAX_RETRY: Duration = Duration::from_secs(8);

fn run<S>(events: mpsc::Receiver<Event>, mut open: impl FnMut() -> Option<S>) {
    let mut delay = FIRST_RETRY;
    loop {
        if let Some(stream) = open() {
            let started = Instant::now();
            if !matches!(events.recv(), Ok(Event::Lost)) {
                return;
            }
            drop(stream);
            // A device that accepts play but immediately fails needs backoff too.
            if started.elapsed() >= MAX_RETRY {
                delay = FIRST_RETRY;
            }
        }
        let deadline = Instant::now() + delay;
        loop {
            match events.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
                Err(mpsc::RecvTimeoutError::Timeout) => break,
                Ok(Event::Lost) => continue,
                _ => return,
            }
        }
        delay = (delay * 2).min(MAX_RETRY);
    }
}

fn preferred_buffer(size: &SupportedBufferSize) -> Option<cpal::BufferSize> {
    match *size {
        SupportedBufferSize::Range { min, max } if min <= max && max > 0 => {
            Some(cpal::BufferSize::Fixed(512_u32.clamp(min, max)))
        }
        _ => None,
    }
}

fn open(inbox: &Arc<Inbox>, events: &mpsc::Sender<Event>) -> Option<cpal::Stream> {
    let device = cpal::default_host().default_output_device()?;
    let format = device.default_output_config().ok()?;
    let mut config = format.config();
    if config.channels == 0 || config.sample_rate.0 < 8000 {
        return None;
    }
    let build = match format.sample_format() {
        SampleFormat::F32 => stream::<f32>,
        SampleFormat::F64 => stream::<f64>,
        SampleFormat::I8 => stream::<i8>,
        SampleFormat::I16 => stream::<i16>,
        SampleFormat::I24 => stream::<cpal::I24>,
        SampleFormat::I32 => stream::<i32>,
        SampleFormat::I64 => stream::<i64>,
        SampleFormat::U8 => stream::<u8>,
        SampleFormat::U16 => stream::<u16>,
        SampleFormat::U32 => stream::<u32>,
        SampleFormat::U64 => stream::<u64>,
        _ => return None,
    };
    if let Some(size) = preferred_buffer(format.buffer_size()) {
        config.buffer_size = size;
        if let Some(stream) = build(&device, &config, inbox.clone(), events.clone()) {
            return Some(stream);
        }
        config.buffer_size = cpal::BufferSize::Default;
    }
    build(&device, &config, inbox.clone(), events.clone())
}

fn stream<T: SizedSample + FromSample<f32>>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    inbox: Arc<Inbox>,
    events: mpsc::Sender<Event>,
) -> Option<cpal::Stream> {
    let mut mixer = Mixer::new(config.sample_rate.0 as f32);
    let channels = config.channels as usize;
    let mut first = true;
    let mut notify = Some(events);
    let stream = device
        .build_output_stream(
            config,
            move |data: &mut [T], _| {
                inbox.drain(&mut mixer, Instant::now(), first);
                first = false;
                // dasp integer conversions require a half-open [-1, 1) interval.
                let convert = |value: f32| T::from_sample(value.min(1_f32.next_down()));
                for frame in data.chunks_exact_mut(channels) {
                    let [left, right] = mixer.next();
                    if channels == 1 {
                        frame[0] = convert((left + right) * 0.5);
                    } else {
                        frame[0] = convert(left);
                        frame[1] = convert(right);
                        frame[2..].fill(T::EQUILIBRIUM);
                    }
                }
            },
            move |_| {
                if let Some(tx) = notify.take() {
                    let _ = tx.send(Event::Lost);
                }
            },
            None,
        )
        .ok()?;
    stream.play().ok()?;
    Some(stream)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_input_and_initial_stop_do_not_open_a_device() {
        let mut audio = Audio::new();
        audio.play("{}");
        audio.play(r#"{"type":"stop"}"#);
        audio.play(r#"{"type":"note","wave":"bad"}"#);
        assert!(audio.output.is_none());
    }

    #[test]
    fn device_loss_waits_before_reopening_and_shutdown_interrupts_retry() {
        let (tx, rx) = mpsc::channel();
        let mut attempts = 0;
        let start = Instant::now();
        run(rx, || {
            attempts += 1;
            match attempts {
                1 => {
                    tx.send(Event::Lost).unwrap();
                    Some(())
                }
                2 => {
                    tx.send(Event::Shutdown).unwrap();
                    None
                }
                _ => panic!("worker ignored shutdown"),
            }
        });
        assert_eq!(attempts, 2);
        assert!(start.elapsed() >= FIRST_RETRY);
    }

    #[test]
    fn fixed_buffer_respects_device_limits() {
        for (min, max, expected) in [(64, 1024, 512), (16, 256, 256), (1024, 2048, 1024)] {
            assert!(
                matches!(preferred_buffer(&SupportedBufferSize::Range { min, max }),
                Some(cpal::BufferSize::Fixed(size)) if size == expected)
            );
        }
        assert!(preferred_buffer(&SupportedBufferSize::Unknown).is_none());
    }
}
