use winit::keyboard::KeyCode;

const FOCUS_LOST: u32 = 1 << 11;

#[derive(Default)]
pub(crate) struct Controls {
    #[cfg(feature = "gamepad")]
    pad: Option<crate::gamepad::Pad>,
    held: u32,
    tapped: u32,
}

impl Controls {
    pub fn connect() -> Self {
        Self {
            #[cfg(feature = "gamepad")]
            pad: crate::gamepad::Pad::connect(),
            ..Self::default()
        }
    }

    pub fn key(&mut self, key: KeyCode, pressed: bool) {
        // Keep aliases separate until sampling. Releasing A while Left is held
        // must not stop movement. The second bank is folded into the first.
        let bit = 1
            << match key {
                KeyCode::ArrowLeft => 0,
                KeyCode::ArrowRight => 1,
                KeyCode::Space => 2,
                KeyCode::ArrowUp => 3,
                KeyCode::ArrowDown => 4,
                KeyCode::KeyE => 5,
                KeyCode::KeyR => 6,
                KeyCode::KeyM => 7,
                KeyCode::Escape => 8,
                KeyCode::KeyN => 9,
                KeyCode::Enter => 10,
                KeyCode::KeyA => 16,
                KeyCode::KeyD => 17,
                KeyCode::KeyW => 19,
                KeyCode::KeyS => 20,
                KeyCode::NumpadEnter => 26,
                _ => return,
            };
        if pressed {
            self.held |= bit;
            self.tapped |= bit;
        } else {
            self.held &= !bit;
        }
    }

    pub fn blur(&mut self) {
        #[cfg(feature = "gamepad")]
        if let Some(pad) = &mut self.pad {
            pad.blur();
        }
        self.held = 0;
        self.tapped = FOCUS_LOST;
    }

    pub fn sample(&mut self) -> u32 {
        let keys = self.held | std::mem::take(&mut self.tapped);
        let bits = (keys & 0xffff) | (keys >> 16);
        #[cfg(feature = "gamepad")]
        if bits & FOCUS_LOST == 0 {
            if let Some(pad) = &mut self.pad {
                return bits | pad.sample();
            }
        }
        bits
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_taps_survive_one_sample() {
        let mut keyboard = Controls::default();
        keyboard.key(KeyCode::Space, true);
        keyboard.key(KeyCode::Space, false);
        assert_eq!(keyboard.sample(), 4);
        assert_eq!(keyboard.sample(), 0);
    }

    #[test]
    fn aliases_are_independent_and_blur_clears_all_pending_input() {
        let mut keyboard = Controls::default();
        keyboard.key(KeyCode::KeyD, true);
        keyboard.key(KeyCode::ArrowRight, true);
        assert_eq!(keyboard.sample(), 2);
        keyboard.key(KeyCode::KeyD, false);
        assert_eq!(keyboard.sample(), 2);
        keyboard.key(KeyCode::Space, true);
        keyboard.blur();
        assert_eq!(keyboard.sample(), FOCUS_LOST);
        assert_eq!(keyboard.sample(), 0);
    }
}
