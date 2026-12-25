//! Fixed 120 Hz traversal. Positions are in pixels, positive y points down.

const DT: f64 = 1.0 / 120.0;
type Body = [f64; 4];

fn approach(speed: f64, target: f64, acceleration: f64) -> f64 {
    let change = acceleration * DT;
    speed + (target - speed).clamp(-change, change)
}

// The stopping distance v² / (2a) limits approach speed at either end.
// Only cancel outward motion so reversing away from a stop works immediately.
fn coast(x: f64, vx: f64, left: f64, right: f64, deceleration: f64) -> (f64, f64) {
    let x = x.clamp(left, right);
    let vx = vx.clamp(
        -(2.0 * deceleration * (x - left)).sqrt(),
        (2.0 * deceleration * (right - x)).sqrt(),
    );
    let next = x + vx * DT;
    if next <= left || next >= right {
        (next.clamp(left, right), 0.0)
    } else {
        (next, vx)
    }
}

fn unit(x: f64, y: f64) -> (f64, f64) {
    let distance = (x * x + y * y).sqrt();
    if distance < 1e-9 {
        (0.0, 1.0)
    } else {
        (x / distance, y / distance)
    }
}

fn advance(mode: u32, body: Body, input: &[f64]) -> Option<Body> {
    // Leave headroom for squared distances and spring forces.
    if !body.iter().chain(input).all(|v| v.abs() <= 1e100) {
        return None;
    }
    let [x, y, mut vx, mut vy] = body;
    let &[drive, brake, ref environment @ ..] = input else {
        return None;
    };
    let drive = drive.clamp(-1.0, 1.0);
    let brake = brake.clamp(0.0, 1.0);
    match (mode, environment) {
        (0, &[wind_x, wind_y, pitch]) => {
            // Flaring trades airspeed for lift. A stalled wing sinks even in a tailwind.
            let pitch = pitch.clamp(-1.0, 1.0);
            let wind = wind_x.clamp(-240.0, 240.0);
            let air = vx - wind;
            let trim = if drive == 0.0 {
                air * 0.997
            } else {
                drive * (205.0 - 65.0 * pitch)
            };
            let target = trim * (1.0 - brake);
            let speed = approach(air, target, 380.0 + 180.0 * brake);
            vx = (speed + wind).clamp(-480.0, 480.0);
            let lift = ((vx - wind).abs() / 200.0).min(1.35);
            let sink = 155.0 - lift * (110.0 + 65.0 * pitch);
            vy = (vy + (sink + wind_y.clamp(-240.0, 240.0) - vy) * 4.5 * DT).clamp(-320.0, 400.0);
            Some([x + vx * DT, y + vy * DT, vx, vy])
        }
        (1, &[left, right, surface, current, wind]) if left <= right => {
            let drift = current + 0.18 * wind;
            let target = (170.0 * drive + drift).clamp(-260.0, 260.0) * (1.0 - brake);
            let thrust = 85.0 + 175.0 * drive.abs() + 300.0 * brake;
            vx = approach(vx, target, thrust).clamp(-260.0, 260.0);
            let (x, vx) = coast(x, vx, left, right, 240.0);
            let buoyancy = ((surface - y) * 64.0 - vy * 10.0).clamp(-960.0, 960.0);
            vy = (vy + buoyancy * DT).clamp(-165.0, 165.0);
            Some([x, y + vy * DT, vx, vy])
        }
        (2, &[left, right]) if left <= right => {
            let target = drive * 300.0 * (1.0 - brake);
            let traction = if drive == 0.0 { 28.0 } else { 135.0 };
            vx = approach(vx, target, traction + 300.0 * brake).clamp(-300.0, 300.0);
            let (x, vx) = coast(x, vx, left, right, 210.0);
            Some([x, y, vx, 0.0])
        }
        (3, &[ax, ay, length, wind]) if length >= 8.0 => {
            // Integrate along the tangent, then project onto the circle. Carry
            // tangential speed into the new frame so the constraint does no work.
            let (rx, ry) = unit(x - ax, y - ay);
            let speed = vx * ry - vy * rx;
            let force = (drive * 520.0 + wind.clamp(-240.0, 240.0)) * ry - 960.0 * rx;
            let speed =
                ((speed + force * DT) / (1.0 + (0.32 + brake * 8.0) * DT)).clamp(-600.0, 600.0);
            let arc = speed * DT;
            let (rx, ry) = unit(rx * length + ry * arc, ry * length - rx * arc);
            Some([ax + rx * length, ay + ry * length, ry * speed, -rx * speed])
        }
        _ => None,
    }
}

/// Entry for the script hosts. See docs/traverse.md for the packed control layouts.
/// A malformed request returns an empty array without advancing the body.
pub fn step(mode: u32, mut state: Vec<f64>, input: Vec<f64>) -> Vec<f64> {
    let Ok(body) = state.as_slice().try_into() else {
        return Vec::new();
    };
    let Some(result) = advance(mode, body, &input) else {
        return Vec::new();
    };
    state.copy_from_slice(&result);
    state
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::advance;
    use std::cell::Cell;

    // One synchronous, allocation-free mailbox per instance. The host copies
    // the four result slots before starting another call.
    thread_local! {
        static FRAME: Cell<[f64; 11]> = const { Cell::new([0.0; 11]) };
    }

    #[no_mangle]
    pub extern "C" fn traverse_buffer() -> *mut f64 {
        FRAME.with(|frame| frame.as_ptr().cast())
    }

    #[no_mangle]
    pub extern "C" fn traverse_step(mode: u32, count: usize) -> bool {
        let mut frame = FRAME.get();
        let Some(input) = frame[4..].get(..count) else {
            return false;
        };
        let Some(result) = advance(mode, [frame[0], frame[1], frame[2], frame[3]], input) else {
            return false;
        };
        frame[..4].copy_from_slice(&result);
        FRAME.set(frame);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::step;

    #[test]
    fn malformed_frames_do_not_advance() {
        let state = vec![0.0; 4];
        for (mode, input) in [
            (0, vec![0.0; 4]),
            (1, vec![0.0, 0.0, 10.0, 5.0, 3.0, 0.0, 0.0]),
            (2, vec![1.0, 0.0, 0.0, f64::NAN]),
            (3, vec![0.0; 6]),
            (4, vec![0.0; 4]),
        ] {
            assert!(step(mode, state.clone(), input).is_empty());
        }
        assert!(step(0, vec![], vec![0.0; 5]).is_empty());
    }

    #[test]
    fn no_energy_gain_in_an_unforced_swing() {
        let mut body = vec![80.0, 60.0, 0.0, 0.0];
        let energy = |s: &[f64]| 0.5 * (s[2] * s[2] + s[3] * s[3]) + 960.0 * (100.0 - s[1]);
        let initial = energy(&body);
        for _ in 0..2400 {
            body = step(3, body, vec![0.0, 0.0, 0.0, 0.0, 100.0, 0.0]);
            assert!(energy(&body) <= initial);
        }
        assert!(energy(&body) < initial * 0.01);
    }
}
