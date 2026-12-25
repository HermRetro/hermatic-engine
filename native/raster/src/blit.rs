use std::ops::Range;

use crate::pixel::{composite, scale, widely, Mode, Paint};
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
        if alpha == 0 && !mode.erases() {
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

        // The source ends somewhere. Clip once instead of checking every pixel.
        let inside =
            |axis: &Axis, i: usize, size: usize| (0..size as i64).contains(&axis.sample(i));
        while !xs.is_empty() && !inside(&x, xs.start, source.width) {
            xs.start += 1;
        }
        while !xs.is_empty() && !inside(&x, xs.end - 1, source.width) {
            xs.end -= 1;
        }
        if xs.is_empty() {
            return;
        }
        // Most draws are cached tiles in their own size. Their rows are taken as
        // they are, or backwards for an image that is turned around.
        let same = x.length.abs() == x.span;
        let start = x.sample(xs.start).min(x.sample(xs.end - 1)) as usize;
        if !same {
            self.columns.clear();
            self.columns
                .extend(xs.clone().map(|i| x.sample(i) as usize));
        }
        widely(Image {
            target,
            source,
            xs,
            ys,
            y,
            start,
            backwards: x.length < 0,
            columns: (!same).then_some(&self.columns),
            alpha,
            mode,
        });
    }
}

/// The visible part of an image on its way to the target.
struct Image<'a> {
    target: &'a mut Surface,
    source: &'a Surface,
    xs: Range<usize>,
    ys: Range<usize>,
    y: Axis,
    /// The leftmost column of the source.
    start: usize,
    backwards: bool,
    /// Where each column of a scaled image comes from.
    columns: Option<&'a Vec<usize>>,
    alpha: u8,
    mode: Mode,
}

impl Paint for Image<'_> {
    #[inline(always)]
    fn paint(self) {
        let (alpha, mode) = (self.alpha, self.mode);
        for row in self.ys {
            let from = self.y.sample(row);
            if !(0..self.source.height as i64).contains(&from) {
                continue;
            }
            let range = self.target.row(row, self.xs.clone());
            let out = &mut self.target.pixels[range];
            let input = row_pixels(self.source, from as usize);
            if let Some(columns) = self.columns {
                shade(out, columns.iter().map(|&i| input[i]), alpha, mode);
                continue;
            }
            let input = input[self.start..self.start + out.len()].iter().copied();
            if self.backwards {
                shade(out, input.rev(), alpha, mode);
            } else {
                shade(out, input, alpha, mode);
            }
        }
    }
}

fn row_pixels(surface: &Surface, y: usize) -> &[u32] {
    &surface.pixels[surface.row(y, 0..surface.width)]
}

#[inline(always)]
fn shade(out: &mut [u32], input: impl Iterator<Item = u32>, alpha: u8, mode: Mode) {
    if alpha == 255 {
        composite(out, input, mode);
    } else {
        composite(out, input.map(|src| scale(src, alpha)), mode);
    }
}
