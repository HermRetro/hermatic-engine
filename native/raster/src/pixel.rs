//! Public colors are straight RGBA. Storing premultiplied pixels lets a layer
//! be reused across frames without dividing by alpha for every composite.

#[derive(Clone, Copy)]
pub(crate) enum Mode {
    Over,
    Copy,
    Lighter,
    Atop,
    Out,
    In,
    Multiply,
}

impl From<u32> for Mode {
    fn from(mode: u32) -> Self {
        match mode {
            1 => Self::Copy,
            2 => Self::Lighter,
            3 => Self::Atop,
            4 => Self::Out,
            5 => Self::In,
            6 => Self::Multiply,
            _ => Self::Over,
        }
    }
}

// Scale two 8-bit channels in parallel. Round each lane to the nearest
// integer on division by 255, without any carry between the lanes.
#[inline]
fn pair(channels: u32, factor: u32) -> u32 {
    let product = channels * factor + 0x0080_0080;
    ((product + ((product >> 8) & 0x00ff_00ff)) >> 8) & 0x00ff_00ff
}

#[inline]
pub(crate) fn scale(rgba: u32, factor: u8) -> u32 {
    let high = pair((rgba >> 8) & 0x00ff_00ff, factor as u32);
    let low = pair(rgba & 0x00ff_00ff, factor as u32);
    (high << 8) | low
}

#[inline]
pub(crate) fn premultiply(rgba: u32) -> u32 {
    match rgba as u8 {
        0 => 0,
        255 => rgba,
        a => scale(rgba | 255, a),
    }
}

#[inline]
pub(crate) fn straight(rgba: u32) -> [u8; 4] {
    let a = rgba & 255;
    if a == 0 || a == 255 {
        return rgba.to_be_bytes();
    }
    let mut result = rgba.to_be_bytes();
    for c in &mut result[..3] {
        *c = ((*c as u32 * 255 + a / 2) / a) as u8;
    }
    result
}

#[inline]
pub(crate) fn over(src: u32, dst: u32) -> u32 {
    match src as u8 {
        0 => dst,
        255 => src,
        // The premultiplied source is bounded by its alpha, so no channel
        // can overflow after adding in the uncovered part of the destination.
        a => src + scale(dst, 255 - a),
    }
}

#[inline]
pub(crate) fn blend(src: u32, dst: u32, mode: Mode) -> u32 {
    let sa = src as u8;
    let da = dst as u8;
    match mode {
        Mode::Over => over(src, dst),
        Mode::Copy => src,
        Mode::In => scale(src, da),
        Mode::Out => scale(dst, 255 - sa),
        Mode::Atop => scale(src, da) + scale(dst, 255 - sa),
        Mode::Lighter => {
            let mut result = src.to_be_bytes();
            for (channel, other) in result.iter_mut().zip(dst.to_be_bytes()) {
                *channel = channel.saturating_add(other);
            }
            u32::from_be_bytes(result)
        }
        Mode::Multiply => {
            // Non-overlapping parts keep their original colors. Summing the
            // terms before rounding keeps transparent edges premultiplied.
            let mut result = src.to_be_bytes();
            for (channel, other) in result.iter_mut().zip(dst.to_be_bytes()) {
                let s = *channel as u32;
                let d = other as u32;
                *channel =
                    ((s * d + s * (255 - da as u32) + d * (255 - sa as u32) + 127) / 255) as u8;
            }
            u32::from_be_bytes(result)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packed_channel_scaling_rounds_like_independent_channels() {
        for value in 0..=255u8 {
            for alpha in 0..=255u8 {
                let rgba = [value, 255 - value, value ^ 0xa5, value ^ 0x5a];
                let scaled = scale(u32::from_be_bytes(rgba), alpha).to_be_bytes();
                assert_eq!(
                    scaled,
                    rgba.map(|n| ((n as u32 * alpha as u32 + 127) / 255) as u8)
                );
            }
        }
    }
}
