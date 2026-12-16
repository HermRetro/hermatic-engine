//! Native presentation of an opaque, fixed-resolution RGBA8 game frame.
#![forbid(unsafe_code)]

mod app;
#[cfg(feature = "gamepad")]
mod gamepad;
mod gpu;
mod input;
mod layout;
mod software;

use std::sync::Arc;
use winit::{dpi::PhysicalSize, window::Window};

type Size = PhysicalSize<u32>;
type WindowRef = Arc<Window>;

/// Start the desktop event loop on the main thread.
///
/// The callback receives elapsed seconds (bounded to 100 ms), keyboard state and
/// a persistent RGBA8 buffer. The caller owns fixed simulation steps, including
/// fractional time carried between draws. See the crate README for key bits.
pub fn run(
    title: &str,
    width: u32,
    height: u32,
    frame: impl FnMut(f64, u32, &mut [u8]) -> Result<(), String> + 'static,
) -> Result<(), String> {
    if width == 0 || height == 0 || width.max(height) > 8192 || width * height > 16_777_216 {
        return Err("Invalid game frame size (maximum 8192 per axis and 16 megapixels)".into());
    }
    app::start(title, Size::new(width, height), frame)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_dimensions_before_starting_a_window() {
        for (w, h) in [(0, 1), (1, u32::MAX), (8192, 8192)] {
            assert!(run("", w, h, |_, _, _| Ok(())).is_err());
        }
    }
}
