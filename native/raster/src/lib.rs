//! Bounded software surfaces for the native pixel-art player.
//!
//! Rectangles are in physical pixels. A caller resolves transforms and clips
//! solid fills before drawing. Image blits accept a separate destination clip
//! so clipping a scaled image never changes its sampling grid.

mod blit;
mod pixel;

use std::collections::HashMap;
use std::ops::Range;

use pixel::{blend, premultiply, straight, Mode};

const MAX_SIDE: u32 = 16384;
const MAX_PIXELS: usize = 16 * 1024 * 1024;
const MAX_TOTAL_PIXELS: usize = 40 * 1024 * 1024;
const MAX_SURFACES: usize = 8192;

fn area(w: u32, h: u32) -> Option<usize> {
    if w > MAX_SIDE || h > MAX_SIDE {
        return None;
    }
    let n = w as usize * h as usize;
    (n <= MAX_PIXELS).then_some(n)
}

struct Surface {
    width: usize,
    height: usize,
    pixels: Vec<u32>,
}

impl Surface {
    fn row(&self, y: usize, x: Range<usize>) -> Range<usize> {
        let offset = y * self.width;
        offset + x.start..offset + x.end
    }
}

// Use wider arithmetic for transformed or hostile offscreen coordinates.
fn bounds(origin: i32, length: i32, extent: usize) -> Range<usize> {
    let start = origin as i64;
    let end = start + length as i64;
    let clip = |x: i64| x.clamp(0, extent as i64) as usize;
    clip(start.min(end))..clip(start.max(end))
}

/// Independent surfaces addressed by host-assigned IDs. The pool never evicts
/// live content. Call `remove` when its associated canvas is released.
#[derive(Default)]
pub struct Surfaces {
    layers: HashMap<u32, Surface>,
    pixels: usize,
    // Reuse the lookup table between scaled blits and across frames.
    columns: Vec<usize>,
}

impl Surfaces {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn count(&self) -> usize {
        self.layers.len()
    }

    /// Number of bytes currently held by pixel buffers, excluding metadata.
    pub fn bytes(&self) -> usize {
        self.pixels * 4
    }

    /// Create or clear a surface. A failed resize preserves the previous one.
    pub fn resize(&mut self, id: u32, w: u32, h: u32) -> Result<(), String> {
        let size = area(w, h).ok_or("Canvas size exceeds the surface limit")?;
        let old = self.layers.get(&id);
        if old.is_none() && self.layers.len() >= MAX_SURFACES {
            return Err("Too many active canvases".into());
        }
        let total = self.pixels - old.map_or(0, |s| s.pixels.len()) + size;
        if total > MAX_TOTAL_PIXELS {
            return Err("Canvas memory budget exceeded".into());
        }
        let width = w as usize;
        let height = h as usize;
        if let Some(surface) = self.layers.get_mut(&id) {
            if size == surface.pixels.len() {
                surface.width = width;
                surface.height = height;
                surface.pixels.fill(0);
                return Ok(());
            }
        }
        let mut pixels = Vec::new();
        pixels
            .try_reserve_exact(size)
            .map_err(|_| "Canvas allocation failed")?;
        pixels.resize(size, 0);
        self.layers.insert(
            id,
            Surface {
                width,
                height,
                pixels,
            },
        );
        self.pixels = total;
        Ok(())
    }

    pub fn remove(&mut self, id: u32) {
        if let Some(surface) = self.layers.remove(&id) {
            self.pixels -= surface.pixels.len();
        }
    }

    /// Paint a solid straight color packed as 0xRRGGBBAA. A negative extent
    /// grows the rectangle toward smaller coordinates. Mode 1 with color 0
    /// clears the rectangle.
    #[allow(clippy::too_many_arguments)]
    pub fn fill(&mut self, id: u32, x: i32, y: i32, w: i32, h: i32, rgba: u32, mode: u32) {
        let Some(surface) = self.layers.get_mut(&id) else {
            return;
        };
        let xs = bounds(x, w, surface.width);
        let ys = bounds(y, h, surface.height);
        if xs.is_empty() || ys.is_empty() {
            return;
        }
        let color = premultiply(rgba);
        let mode = Mode::from(mode);
        if matches!(mode, Mode::Over) && color == 0 {
            return;
        }
        let replace =
            matches!(mode, Mode::Copy) || matches!(mode, Mode::Over) && color as u8 == 255;
        for row in ys {
            let range = surface.row(row, xs.clone());
            let pixels = &mut surface.pixels[range];
            if replace {
                pixels.fill(color);
            } else {
                for pixel in pixels {
                    *pixel = blend(color, *pixel, mode);
                }
            }
        }
    }

    /// Copy into a reusable straight RGBA8 presentation buffer. A missing
    /// surface or a mismatched output buffer produces transparent black.
    pub fn output(&self, id: u32, dst: &mut [u8]) {
        if let Some(surface) = self.layers.get(&id) {
            if surface.pixels.len() * 4 == dst.len() {
                unpack(&surface.pixels, dst);
                return;
            }
        }
        dst.fill(0);
    }

    /// Composite over the display's black backdrop. Keep straight alpha for PNGs.
    pub fn present(&self, id: u32, dst: &mut [u8]) {
        if let Some(surface) = self.layers.get(&id) {
            if surface.pixels.len() * 4 == dst.len() {
                for (pixel, color) in dst.as_chunks_mut::<4>().0.iter_mut().zip(&surface.pixels) {
                    pixel.copy_from_slice(&(color | 255).to_be_bytes());
                }
                return;
            }
        }
        dst.fill(0);
    }

    pub fn rgba(&self, id: u32) -> Vec<u8> {
        let Some(surface) = self.layers.get(&id) else {
            return Vec::new();
        };
        let mut dst = vec![0; surface.pixels.len() * 4];
        unpack(&surface.pixels, &mut dst);
        dst
    }

    /// Return a tightly packed RGBA8 rectangle, padding outside the surface
    /// with transparent black. Oversized requests return an empty vector.
    pub fn read_pixels(&self, id: u32, x: i32, y: i32, w: u32, h: u32) -> Vec<u8> {
        let Some(size) = area(w, h) else {
            return Vec::new();
        };
        let mut dst = vec![0; size * 4];
        if let Some(surface) = self.layers.get(&id) {
            transfer(surface.width, surface.height, x, y, w, h, |row, bytes| {
                unpack(&surface.pixels[row], &mut dst[bytes]);
            });
        }
        dst
    }

    /// Replace pixels with straight RGBA8 data. Ignores incomplete input.
    pub fn write_pixels(&mut self, id: u32, x: i32, y: i32, w: u32, h: u32, data: &[u8]) {
        let Some(size) = area(w, h) else { return };
        if data.len() < size * 4 {
            return;
        }
        let Some(surface) = self.layers.get_mut(&id) else {
            return;
        };
        transfer(surface.width, surface.height, x, y, w, h, |row, bytes| {
            for (pixel, channels) in surface.pixels[row]
                .iter_mut()
                .zip(data[bytes].as_chunks::<4>().0)
            {
                *pixel = premultiply(u32::from_be_bytes(*channels));
            }
        });
    }
}

fn unpack(src: &[u32], dst: &mut [u8]) {
    for (&pixel, bytes) in src.iter().zip(dst.as_chunks_mut::<4>().0) {
        *bytes = straight(pixel);
    }
}

// Pair the visible pixels in each canvas row with the corresponding bytes
// of the caller's *unclipped* image rectangle.
fn transfer(
    width: usize,
    height: usize,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    mut op: impl FnMut(Range<usize>, Range<usize>),
) {
    let xs = bounds(x, w as i32, width);
    if xs.is_empty() {
        return;
    }
    let skip = (xs.start as i64 - x as i64) as usize;
    for py in bounds(y, h as i32, height) {
        let position = py * width + xs.start;
        let offset = ((py as i64 - y as i64) as usize * w as usize + skip) * 4;
        op(position..position + xs.len(), offset..offset + xs.len() * 4);
    }
}
