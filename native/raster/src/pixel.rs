//! Public colors are straight RGBA. Storing premultiplied pixels lets a layer
//! be reused across frames without dividing by alpha for every composite.

/// The compositing modes of the Canvas standard. The numbers are part of the host interface.
#[derive(Clone, Copy, PartialEq)]
#[repr(u32)]
pub(crate) enum Mode {
    Over,
    Copy,
    Lighter,
    Atop,
    Out,
    In,
    Multiply,
    SourceOut,
    DestinationIn,
    DestinationAtop,
    Behind,
    Xor,
    Screen,
    Overlay,
    Darken,
    Lighten,
    Dodge,
    Burn,
    HardLight,
    SoftLight,
    Difference,
    Exclusion,
    Hue,
    Saturation,
    Color,
    Luminosity,
}

impl Mode {
    const ALL: [Self; 26] = [
        Self::Over,
        Self::Copy,
        Self::Lighter,
        Self::Atop,
        Self::Out,
        Self::In,
        Self::Multiply,
        Self::SourceOut,
        Self::DestinationIn,
        Self::DestinationAtop,
        Self::Behind,
        Self::Xor,
        Self::Screen,
        Self::Overlay,
        Self::Darken,
        Self::Lighten,
        Self::Dodge,
        Self::Burn,
        Self::HardLight,
        Self::SoftLight,
        Self::Difference,
        Self::Exclusion,
        Self::Hue,
        Self::Saturation,
        Self::Color,
        Self::Luminosity,
    ];

    /// A transparent source leaves the canvas alone in every mode but these.
    pub fn erases(self) -> bool {
        matches!(
            self,
            Self::Copy | Self::In | Self::SourceOut | Self::DestinationIn | Self::DestinationAtop
        )
    }
}

impl From<u32> for Mode {
    fn from(mode: u32) -> Self {
        Self::ALL.get(mode as usize).copied().unwrap_or(Self::Over)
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

// The premultiplied source is bounded by its alpha, so no channel can overflow
// after adding in the uncovered part of the destination.
#[inline]
fn over(src: u32, dst: u32) -> u32 {
    src + scale(dst, 255 - src as u8)
}

/// Blends a row of sources onto the pixels below them. The mode is chosen once
/// for the whole row, so that the compiler can handle several pixels at a time.
#[inline(always)]
pub(crate) fn composite(out: &mut [u32], sources: impl Iterator<Item = u32>, mode: Mode) {
    #[inline(always)]
    fn each(out: &mut [u32], sources: impl Iterator<Item = u32>, blend: impl Fn(u32, u32) -> u32) {
        for (dst, src) in out.iter_mut().zip(sources) {
            *dst = blend(src, *dst);
        }
    }
    match mode {
        Mode::Over => each(out, sources, over),
        Mode::Copy => each(out, sources, |src, _| src),
        Mode::In => each(out, sources, |src, dst| scale(src, dst as u8)),
        Mode::Out => each(out, sources, |src, dst| scale(dst, 255 - src as u8)),
        Mode::Atop => each(out, sources, |src, dst| {
            scale(src, dst as u8) + scale(dst, 255 - src as u8)
        }),
        Mode::Lighter => each(out, sources, |src, dst| channels(src, dst, |s, d| s + d)),
        // Non-overlapping parts keep their original colors. Summing the terms
        // before rounding keeps transparent edges premultiplied.
        Mode::Multiply => each(out, sources, |src, dst| {
            let (sa, da) = (src & 255, dst & 255);
            channels(src, dst, |s, d| {
                (s * d + s * (255 - da) + d * (255 - sa) + 127) / 255
            })
        }),
        Mode::SourceOut => each(out, sources, |src, dst| scale(src, 255 - dst as u8)),
        Mode::Behind => each(out, sources, |src, dst| over(dst, src)),
        Mode::DestinationIn => each(out, sources, |src, dst| scale(dst, src as u8)),
        Mode::DestinationAtop => each(out, sources, |src, dst| {
            scale(dst, src as u8) + scale(src, 255 - dst as u8)
        }),
        Mode::Xor => each(out, sources, |src, dst| {
            scale(src, 255 - dst as u8) + scale(dst, 255 - src as u8)
        }),
        _ => each(out, sources, |src, dst| mix(src, dst, mode)),
    }
}

/// A loop over many pixels. Implementations are always inlined, or they would be
/// compiled once for every computer instead of once for each kind.
pub(crate) trait Paint {
    fn paint(self);
}

/// Paints with the wide registers most computers have. A game has to start on
/// the others as well, so this is decided while it runs.
pub(crate) fn widely(work: impl Paint) {
    #[cfg(target_arch = "x86_64")]
    {
        #[target_feature(enable = "avx2")]
        fn wide(work: impl Paint) {
            work.paint();
        }
        if std::arch::is_x86_feature_detected!("avx2") {
            // SAFETY: this computer has just said that it knows them.
            return unsafe { wide(work) };
        }
    }
    work.paint();
}

#[inline]
fn channels(src: u32, dst: u32, blend: impl Fn(u32, u32) -> u32) -> u32 {
    let mut result = src.to_be_bytes();
    for (channel, other) in result.iter_mut().zip(dst.to_be_bytes()) {
        *channel = blend(*channel as u32, other as u32).min(255) as u8;
    }
    u32::from_be_bytes(result)
}

type Rgb = [f32; 3];

/// The blend modes that need more than whole numbers. Colors and alphas are
/// premultiplied and between 0 and 1. See the Compositing and Blending standard.
#[inline(never)]
fn mix(src: u32, dst: u32, mode: Mode) -> u32 {
    let unpack = |pixel: u32| pixel.to_be_bytes().map(|n| n as f32 / 255.0);
    let [sr, sg, sb, sa] = unpack(src);
    let [dr, dg, db, da] = unpack(dst);
    let (s, d) = ([sr, sg, sb], [dr, dg, db]);
    let light = |s: f32, d: f32, dark: bool| {
        if dark {
            2.0 * s * d
        } else {
            sa * da - 2.0 * (da - d) * (sa - s)
        }
    };
    // The part where the two overlap, scaled by both alphas.
    let both = match mode {
        Mode::Hue => tone(chroma(s, saturation(d) * sa), luminance(d) * sa, sa * da),
        Mode::Saturation => tone(chroma(d, saturation(s) * da), luminance(d) * sa, sa * da),
        Mode::Color => tone(s.map(|s| s * da), luminance(d) * sa, sa * da),
        Mode::Luminosity => tone(d.map(|d| d * sa), luminance(s) * da, sa * da),
        _ => std::array::from_fn(|i| {
            let (s, d) = (s[i], d[i]);
            match mode {
                Mode::Screen => s * da + d * sa - s * d,
                Mode::Overlay => light(s, d, 2.0 * d <= da),
                Mode::HardLight => light(s, d, 2.0 * s <= sa),
                Mode::Darken => (s * da).min(d * sa),
                Mode::Lighten => (s * da).max(d * sa),
                Mode::Difference => (s * da - d * sa).abs(),
                Mode::Exclusion => s * da + d * sa - 2.0 * s * d,
                Mode::Dodge if d == 0.0 => 0.0,
                Mode::Dodge if s >= sa => sa * da,
                Mode::Dodge => sa * da.min(d * sa / (sa - s)),
                Mode::Burn if d >= da => sa * da,
                Mode::Burn if s == 0.0 => 0.0,
                Mode::Burn => sa * (da - da.min((da - d) * sa / s)),
                _ => soften(s, sa, d, da),
            }
        }),
    };
    let color = |i: usize| s[i] * (1.0 - da) + d[i] * (1.0 - sa) + both[i];
    let alpha = sa + da - sa * da;
    let pack = |n: f32| (n.min(alpha) * 255.0 + 0.5) as u8;
    u32::from_be_bytes([pack(color(0)), pack(color(1)), pack(color(2)), pack(alpha)])
}

fn soften(s: f32, sa: f32, d: f32, da: f32) -> f32 {
    if da == 0.0 {
        return 0.0;
    }
    let m = d / da;
    let twice = 2.0 * s - sa;
    if twice <= 0.0 {
        return d * (sa + twice * (1.0 - m));
    }
    let raised = if 4.0 * d <= da {
        ((16.0 * m - 12.0) * m + 4.0) * m
    } else {
        m.sqrt()
    };
    d * sa + da * twice * (raised - m)
}

fn luminance([r, g, b]: Rgb) -> f32 {
    0.3 * r + 0.59 * g + 0.11 * b
}

fn saturation([r, g, b]: Rgb) -> f32 {
    r.max(g).max(b) - r.min(g).min(b)
}

/// Stretches a color to the given distance between its strongest and its weakest channel.
fn chroma(color: Rgb, distance: f32) -> Rgb {
    let [r, g, b] = color;
    let low = r.min(g).min(b);
    let spread = saturation(color);
    if spread == 0.0 {
        return [0.0; 3];
    }
    color.map(|n| (n - low) * distance / spread)
}

/// Moves a color to the given luminance and back into the range up to `alpha`.
fn tone(color: Rgb, target: f32, alpha: f32) -> Rgb {
    let shift = target - luminance(color);
    let color = color.map(|n| n + shift);
    let [r, g, b] = color;
    let low = r.min(g).min(b);
    let high = r.max(g).max(b);
    color.map(|mut n| {
        if low < 0.0 && target > low {
            n = target + (n - target) * target / (target - low);
        }
        if high > alpha && high > target {
            n = target + (n - target) * (alpha - target) / (high - target);
        }
        n.max(0.0)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn premultiplied_colors_stay_below_their_alpha_in_every_mode() {
        let steps = [0, 1, 64, 127, 128, 254, 255];
        let mut pixels = Vec::new();
        for a in steps {
            for n in steps {
                pixels.push(premultiply(u32::from_be_bytes([n, 255 - n, 90, a])));
            }
        }
        for mode in Mode::ALL {
            for &dst in &pixels {
                let mut out = vec![dst; pixels.len()];
                composite(&mut out, pixels.iter().copied(), mode);
                for (result, src) in out.iter().zip(&pixels) {
                    let [r, g, b, a] = result.to_be_bytes();
                    assert!(r.max(g).max(b) <= a, "{src:x} on {dst:x}");
                }
                if !mode.erases() {
                    let mut alone = [dst];
                    composite(&mut alone, std::iter::once(0), mode);
                    assert_eq!(alone, [dst]);
                }
            }
        }
    }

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
