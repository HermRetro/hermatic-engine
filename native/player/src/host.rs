//! Everything a script can reach. Each engine binds these to the globals of the same names.
use crate::storage::Storage;
use hermatic_audio::Audio;
use hermatic_raster::Surfaces;
use std::{cell::RefCell, time::Instant};

pub struct Host {
    pub surfaces: RefCell<Surfaces>,
    /// None for a player nobody listens to.
    audio: Option<RefCell<Audio>>,
    store: RefCell<Storage>,
    start: Instant,
}

impl Host {
    pub fn open(id: &str, headless: bool) -> Self {
        Self {
            surfaces: RefCell::default(),
            audio: (!headless).then(|| RefCell::new(Audio::new())),
            store: RefCell::new(if headless {
                Storage::default()
            } else {
                Storage::open(id)
            }),
            start: Instant::now(),
        }
    }

    /// Milliseconds since the player started.
    pub fn now(&self) -> f64 {
        self.start.elapsed().as_secs_f64() * 1000.0
    }

    pub fn play(&self, json: &str) {
        if let Some(audio) = &self.audio {
            audio.borrow_mut().play(json);
        }
    }

    /// Writes the last save before the program ends without returning.
    pub fn close(&self) {
        drop(self.store.take());
    }

    pub fn get(&self, key: &str) -> Option<String> {
        self.store.borrow().get(key)
    }

    pub fn set(&self, key: String, value: Option<String>) -> Result<(), &'static str> {
        let stored = self.store.borrow_mut().set(key, value);
        stored.map_err(|_| "Failed to write game save")
    }

    /// The numbers after the two IDs come in the order of `Surfaces::blit`.
    pub fn blit(&self, dst: u32, src: u32, args: [i32; 14]) {
        let [sx, sy, sw, sh, dx, dy, dw, dh, alpha, mode, x, y, w, h] = args;
        self.surfaces.borrow_mut().blit(
            dst,
            src,
            sx,
            sy,
            sw,
            sh,
            dx,
            dy,
            dw,
            dh,
            alpha as u8,
            mode as u32,
            [x, y, w, h],
        );
    }
}
