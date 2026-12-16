use crate::{Size, WindowRef};
use std::num::NonZeroU32;

pub(crate) struct Software {
    surface: softbuffer::Surface<WindowRef, WindowRef>,
    columns: Vec<usize>,
    size: Size,
}

impl Software {
    pub fn new(window: WindowRef) -> Result<Self, String> {
        let context = softbuffer::Context::new(window.clone()).map_err(|e| e.to_string())?;
        let surface = softbuffer::Surface::new(&context, window).map_err(|e| e.to_string())?;
        Ok(Self {
            surface,
            columns: Vec::new(),
            size: Size::new(0, 0),
        })
    }

    pub fn draw(
        &mut self,
        target: Size,
        source: Size,
        view: Size,
        pixels: &[u8],
    ) -> Result<bool, String> {
        let (Some(w), Some(h)) = (
            NonZeroU32::new(target.width),
            NonZeroU32::new(target.height),
        ) else {
            return Ok(false);
        };
        if target != self.size {
            self.surface.resize(w, h).map_err(|e| e.to_string())?;
            self.size = target;
            self.columns = (0..view.width)
                .map(|i| nearest(i, source.width, view.width) * 4)
                .collect();
        }
        let window = self.surface.window().clone();
        let mut buffer = self.surface.buffer_mut().map_err(|e| e.to_string())?;
        blit(&mut buffer, target, source, view, pixels, &self.columns);
        window.pre_present_notify();
        buffer.present().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

// Match GPU sampling at the center of every destination pixel.
fn nearest(i: u32, source: u32, target: u32) -> usize {
    ((2 * i as u64 + 1) * source as u64 / (2 * target as u64)) as usize
}

fn blit(out: &mut [u32], target: Size, source: Size, view: Size, pixels: &[u8], columns: &[usize]) {
    let start = (target.height - view.height) / 2;
    let left = ((target.width - view.width) / 2) as usize;
    let stride = target.width as usize;
    let top = start as usize * stride;
    let bottom = top + view.height as usize * stride;
    out[..top].fill(0);
    out[bottom..].fill(0);
    let mut previous = None;
    for y in 0..view.height {
        let offset = nearest(y, source.height, view.height) * source.width as usize * 4;
        let start = top + y as usize * stride;
        // On integer-scaled displays only convert and expand each source row
        // once. A copied row also contains the already cleared side bars.
        if previous == Some(offset) {
            out.copy_within(start - stride..start, start);
            continue;
        }
        previous = Some(offset);
        let row = &mut out[start..start + stride];
        let (before, rest) = row.split_at_mut(left);
        let (image, after) = rest.split_at_mut(columns.len());
        before.fill(0);
        after.fill(0);
        for (dst, x) in image.iter_mut().zip(columns) {
            let i = offset + x;
            *dst = u32::from_be_bytes([0, pixels[i], pixels[i + 1], pixels[i + 2]]);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crops_nothing_and_clears_both_bars_on_reused_buffers() {
        let src = [255, 0, 0, 255, 0, 128, 1, 255];
        let mut out = [u32::MAX; 16];
        let columns: Vec<_> = (0..4).map(|x| 4 * nearest(x, 2, 4)).collect();
        blit(
            &mut out,
            Size::new(4, 4),
            Size::new(2, 1),
            Size::new(4, 2),
            &src,
            &columns,
        );
        assert_eq!(out[..4], [0; 4]);
        assert_eq!(out[4..8], [0xff0000, 0xff0000, 0x008001, 0x008001]);
        assert_eq!(out[8..12], out[4..8]);
        assert_eq!(out[12..], [0; 4]);
        assert_eq!(nearest(0, 3, 1), 1);
    }

    #[test]
    fn repeated_rows_preserve_transitions_and_odd_side_bars() {
        let src = [1, 2, 3, 255, 4, 5, 6, 255];
        let mut out = [u32::MAX; 36];
        blit(
            &mut out,
            Size::new(6, 6),
            Size::new(1, 2),
            Size::new(3, 6),
            &src,
            &[0; 3],
        );
        for (i, row) in out.as_chunks::<6>().0.iter().enumerate() {
            let rgb = if i < 3 { 0x010203 } else { 0x040506 };
            assert_eq!(*row, [0, rgb, rgb, rgb, 0, 0]);
        }
    }
}
