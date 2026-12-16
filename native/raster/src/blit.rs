use std::ops::Range;

use crate::pixel::{blend, over, scale, Mode};
use crate::{Surface, Surfaces};

/// Coordinates for one axis of a clipped nearest-neighbor draw.
struct Axis {
    src: i64,
    span: i64,
    dst: i64,
    length: i64,
}

impl Axis {
    fn new(src: i32, span: i32, dst: i32, length: i32) -> Self {
        let span = span as i64;
        Self {
            src: src as i64 + span.min(0),
            span: span.abs(),
            dst: dst as i64,
            length: length as i64,
        }
    }

    fn visible(&self, size: usize, clip: i32, width: i32) -> Range<usize> {
        if self.span == 0 || width <= 0 {
            return 0..0;
        }
        let low = self.dst + self.length.min(0);
        let high = self.dst + self.length.max(0);
        let start = low.max(clip as i64).clamp(0, size as i64);
        let end = high.min(clip as i64 + width as i64).clamp(0, size as i64);
        start as usize..end as usize
    }

    #[inline]
    fn sample(&self, position: usize) -> i64 {
        let offset = if self.length > 0 {
            position as i64 - self.dst
        } else {
            self.dst - 1 - position as i64
        };
        // Sample at destination pixel centers. Resolve exact ties toward
        // the preceding source pixel, matching nearest Canvas downsampling.
        self.src + ((2 * offset + 1) * self.span - 1) / (2 * self.length.abs())
    }

    // The transform is monotonic, so the two visible endpoints bound every
    // sampled source pixel. For a self-blit, crop the snapshot to this range.
    fn crop(&mut self, visible: &Range<usize>, size: usize) -> Range<usize> {
        let first = self.sample(visible.start);
        let last = self.sample(visible.end - 1);
        let start = first.min(last).clamp(0, size as i64);
        let end = (first.max(last) + 1).clamp(0, size as i64);
        self.src -= start;
        start as usize..end as usize
    }
}

impl Surfaces {
    /// Scale a source rectangle onto a destination using the original grid.
    /// Negative destination lengths mirror the image around (dx, dy).
    /// `clip` is [x, y, width, height] in destination coordinates.
    #[allow(clippy::too_many_arguments)]
    pub fn blit(
        &mut self,
        dst: u32,
        src: u32,
        sx: i32,
        sy: i32,
        sw: i32,
        sh: i32,
        dx: i32,
        dy: i32,
        dw: i32,
        dh: i32,
        alpha: u8,
        mode: u32,
        clip: [i32; 4],
    ) {
        let mode = Mode::from(mode);
        if alpha == 0 && !matches!(mode, Mode::Copy | Mode::In) {
            return;
        }
        let mut x = Axis::new(sx, sw, dx, dw);
        let mut y = Axis::new(sy, sh, dy, dh);
        let Some(target) = self.layers.get(&dst) else {
            return;
        };
        let mut xs = x.visible(target.width, clip[0], clip[2]);
        let ys = y.visible(target.height, clip[1], clip[3]);
        if xs.is_empty() || ys.is_empty() {
            return;
        }

        // Self-copies must sample the canvas as it was before drawing.
        let snapshot;
        let (target, source) = if dst == src {
            let cols = x.crop(&xs, target.width);
            let rows = y.crop(&ys, target.height);
            if cols.is_empty() || rows.is_empty() {
                return;
            }
            let width = cols.len();
            let height = rows.len();
            let mut pixels = Vec::with_capacity(width * height);
            for row in rows {
                pixels.extend_from_slice(&target.pixels[target.row(row, cols.clone())]);
            }
            snapshot = Surface {
                width,
                height,
                pixels,
            };
            (self.layers.get_mut(&dst).unwrap(), &snapshot)
        } else {
            let [Some(target), Some(source)] = self.layers.get_disjoint_mut([&dst, &src]) else {
                return;
            };
            (target, &*source)
        };

        // Most draws are cached tiles. Copy each visible row directly,
        // clipping the source once instead of checking every pixel.
        let contiguous = x.length == x.span;
        let mut start = 0;
        if contiguous {
            let delta = x.src - x.dst;
            xs.start = (-delta).clamp(xs.start as i64, xs.end as i64) as usize;
            xs.end = (source.width as i64 - delta).clamp(xs.start as i64, xs.end as i64) as usize;
            if xs.is_empty() {
                return;
            }
            start = (xs.start as i64 + delta) as usize;
        } else {
            self.columns.clear();
            self.columns.extend(
                xs.clone()
                    .map(|i| usize::try_from(x.sample(i)).unwrap_or(usize::MAX)),
            );
        }
        for row in ys {
            let from = y.sample(row);
            if !(0..source.height as i64).contains(&from) {
                continue;
            }
            let range = target.row(row, xs.clone());
            let out = &mut target.pixels[range];
            let input = row_pixels(source, from as usize);
            if contiguous {
                composite_row(out, &input[start..start + xs.len()], alpha, mode);
            } else {
                for (dst, &index) in out.iter_mut().zip(&self.columns) {
                    if let Some(&pixel) = input.get(index) {
                        let src = if alpha == 255 {
                            pixel
                        } else {
                            scale(pixel, alpha)
                        };
                        *dst = blend(src, *dst, mode);
                    }
                }
            }
        }
    }
}

fn row_pixels(surface: &Surface, y: usize) -> &[u32] {
    &surface.pixels[surface.row(y, 0..surface.width)]
}

#[inline]
fn composite_row(out: &mut [u32], input: &[u32], alpha: u8, mode: Mode) {
    match (mode, alpha) {
        (Mode::Copy, 255) => out.copy_from_slice(input),
        (Mode::Over, 255) => {
            for (dst, &src) in out.iter_mut().zip(input) {
                *dst = over(src, *dst);
            }
        }
        _ => {
            for (dst, &src) in out.iter_mut().zip(input) {
                let src = if alpha == 255 { src } else { scale(src, alpha) };
                *dst = blend(src, *dst, mode);
            }
        }
    }
}
