use gilrs::{Axis, Button, EventType, GamepadId, Gilrs};

const DEAD_ZONE: f32 = 0.3;

const BUTTONS: [(Button, u32); 11] = [
    (Button::DPadLeft, 1),
    (Button::DPadRight, 1 << 1),
    (Button::South, 1 << 2),
    (Button::DPadUp, 1 << 3),
    (Button::DPadDown, 1 << 4),
    (Button::West, 1 << 5),
    (Button::LeftTrigger, 1 << 6),
    (Button::Select, 1 << 7),
    (Button::Start, 1 << 8),
    (Button::North, 1 << 9),
    (Button::East, 1 << 10),
];

fn stick(x: f32, y: f32) -> u32 {
    let left = u32::from(x < -DEAD_ZONE);
    let right = u32::from(x > DEAD_ZONE) << 1;
    let up = u32::from(y > DEAD_ZONE) << 3;
    let down = u32::from(y < -DEAD_ZONE) << 4;
    left | right | up | down
}

// Keep taps and the post-blur suppression mask scoped to one controller.
// An idle device or an unrelated disconnect must never steal input.
struct Active<Id> {
    id: Option<Id>,
    taps: u32,
    blocked: u32,
}

impl<Id: Copy + Eq> Active<Id> {
    fn new() -> Self {
        Self {
            id: None,
            taps: 0,
            blocked: 0,
        }
    }

    fn engage(&mut self, id: Id, tap: u32) {
        if self.id != Some(id) {
            self.id = Some(id);
            self.taps = 0;
            self.blocked = 0;
        }
        self.taps |= tap;
    }

    fn disconnect(&mut self, id: Id) {
        if self.id == Some(id) {
            *self = Self::new();
        }
    }

    fn sample(&mut self, held: u32, flush: bool) -> u32 {
        let taps = std::mem::take(&mut self.taps);
        if flush {
            self.blocked = held;
            return 0;
        }
        let sample = (held | taps) & !self.blocked;
        self.blocked &= held;
        sample
    }
}

pub(crate) struct Pad {
    devices: Gilrs,
    active: Active<GamepadId>,
    flush: bool,
}

impl Pad {
    pub fn connect() -> Option<Self> {
        Some(Self {
            devices: Gilrs::new().ok()?,
            active: Active::new(),
            flush: false,
        })
    }

    pub fn blur(&mut self) {
        self.flush = true;
    }

    // Drain only a bounded batch after a long suspension. A complete snapshot
    // is safe to consume once the queue is empty.
    fn drain(&mut self) -> bool {
        for _ in 0..256 {
            let Some(event) = self.devices.next_event() else {
                self.devices.inc();
                return true;
            };
            match event.event {
                EventType::ButtonPressed(key, _) => {
                    if let Some((_, bit)) = BUTTONS.iter().find(|(btn, _)| *btn == key) {
                        self.active.engage(event.id, *bit);
                    }
                }
                EventType::AxisChanged(Axis::LeftStickX | Axis::LeftStickY, value, _)
                    if value.abs() > DEAD_ZONE =>
                {
                    self.active.engage(event.id, 0)
                }
                EventType::Disconnected => self.active.disconnect(event.id),
                _ => (),
            }
        }
        false
    }

    pub fn sample(&mut self) -> u32 {
        if !self.drain() {
            self.flush = true;
            return 0;
        }
        let flush = std::mem::take(&mut self.flush);
        let Some(pad) = self
            .active
            .id
            .and_then(|id| self.devices.connected_gamepad(id))
        else {
            self.active = Active::new();
            return 0;
        };
        let mut held = stick(pad.value(Axis::LeftStickX), pad.value(Axis::LeftStickY));
        for (button, bit) in BUTTONS {
            if pad.is_pressed(button) {
                held |= bit;
            }
        }
        self.active.sample(held, flush)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn analog_direction_and_dead_zone_match_the_key_layout() {
        assert_eq!(stick(0.3, -0.3), 0);
        assert_eq!(stick(-0.45, 0.8), (1 << 3) | 1);
        assert_eq!(stick(1., -1.), (1 << 1) | (1 << 4));
    }

    #[test]
    fn each_action_has_one_physical_button() {
        assert_eq!(BUTTONS.iter().fold(0, |bits, (_, bit)| bits | bit), 0x7ff);
    }

    #[test]
    fn active_controller_is_selected_by_use_and_forgets_other_taps() {
        let mut pad = Active::new();
        pad.engage(3, 1);
        pad.engage(3, 2);
        pad.disconnect(7);
        assert_eq!(pad.sample(0, false), 3);
        assert_eq!(pad.sample(0, false), 0);
        pad.engage(3, 4);
        pad.engage(7, 8);
        assert_eq!(pad.sample(0, false), 8);
        pad.engage(7, 16);
        pad.disconnect(7);
        assert_eq!(pad.id, None);
        assert_eq!(pad.sample(0, false), 0);
    }

    #[test]
    fn blur_requires_neutral_only_on_the_previously_held_pad() {
        let mut pad = Active::new();
        pad.engage(2, 4);
        assert_eq!(pad.sample(4, true), 0);
        assert_eq!(pad.sample(4, false), 0);
        assert_eq!(pad.sample(0, false), 0);
        assert_eq!(pad.sample(4, false), 4);
        assert_eq!(pad.sample(4, true), 0);
        pad.engage(6, 4);
        assert_eq!(pad.sample(4, false), 4);
    }
}
