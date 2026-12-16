use hermatic_raster::Surfaces;

const ALL: [i32; 4] = [0, 0, 16384, 16384];

fn red(s: &Surfaces, id: u32) -> Vec<u8> {
    s.rgba(id).as_chunks::<4>().0.iter().map(|p| p[0]).collect()
}

fn ramp(s: &mut Surfaces, id: u32, w: u32, h: u32) {
    s.resize(id, w, h).unwrap();
    for i in 0..w * h {
        s.fill(
            id,
            (i % w) as i32,
            (i / w) as i32,
            1,
            1,
            ((i + 1) << 24) | 255,
            0,
        );
    }
}

#[test]
fn resizing_is_bounded_atomic_and_clears() {
    let mut s = Surfaces::new();
    ramp(&mut s, u32::MAX, 2, 2);
    assert_eq!(s.bytes(), 16);
    assert!(s.resize(u32::MAX, u32::MAX, 1).is_err());
    assert!(s.resize(0, 16384, 16384).is_err());
    assert_eq!(red(&s, u32::MAX), [1, 2, 3, 4]);
    s.resize(u32::MAX, 2, 2).unwrap();
    assert_eq!(s.rgba(u32::MAX), [0; 16]);
    s.resize(1, 1, 3).unwrap();
    assert_eq!(s.bytes(), 28);
    s.remove(1);
    s.remove(1);
    assert_eq!(s.bytes(), 16);
    s.resize(u32::MAX, 8, 0).unwrap();
    assert_eq!(s.bytes(), 0);
    assert!(s.rgba(u32::MAX).is_empty());
    assert!(s.read_pixels(1, 0, 0, 65535, 65535).is_empty());
}

#[test]
fn clipping_preserves_image_stride_and_transparency() {
    let mut s = Surfaces::new();
    s.resize(1, 3, 2).unwrap();
    let data: Vec<_> = (1..=12).flat_map(|i| [i, 0, 0, 255]).collect();
    s.write_pixels(1, -1, -1, 4, 3, &data);
    assert_eq!(red(&s, 1), [6, 7, 8, 10, 11, 12]);
    let crop = s.read_pixels(1, 2, 1, 2, 2);
    assert_eq!(&crop[..4], &[12, 0, 0, 255]);
    assert_eq!(&crop[4..], &[0; 12]);
    s.write_pixels(1, 0, 0, 3, 2, &[1; 23]);
    assert_eq!(red(&s, 1), [6, 7, 8, 10, 11, 12]);
    s.fill(1, 2, 1, -5, -2, 0, 1);
    assert_eq!(red(&s, 1), [0, 0, 8, 10, 11, 12]);
    let mut output = [0; 24];
    s.output(1, &mut output);
    assert_eq!(s.rgba(1), output);
    s.output(2, &mut output);
    assert_eq!(output, [0; 24]);
}

#[test]
fn compositing_handles_translucent_edges() {
    let mut s = Surfaces::new();
    s.resize(1, 1, 1).unwrap();
    // A half-opaque red shape over a half-opaque blue background.
    for (mode, expected) in [
        (0, [170, 0, 85, 192]),
        (1, [255, 0, 0, 128]),
        (2, [128, 0, 128, 255]),
        (3, [128, 0, 128, 128]),
        (4, [0, 0, 255, 64]),
        (5, [255, 0, 0, 64]),
        (6, [85, 0, 85, 192]),
    ] {
        s.fill(1, 0, 0, 1, 1, 0x0000_ff80, 1);
        s.fill(1, 0, 0, 1, 1, 0xff00_0080, mode);
        assert_eq!(s.rgba(1), expected, "mode {mode}");
    }
    s.fill(1, 0, 0, 1, 1, 0xffff_ffff, 1);
    s.fill(1, 0, 0, 1, 1, 0xffff_ffff, 2);
    assert_eq!(s.rgba(1), [255; 4]);
}

#[test]
fn nearest_samples_agree_with_canvas_for_tied_centers_and_flips() {
    let mut s = Surfaces::new();
    ramp(&mut s, 1, 8, 1);
    s.resize(2, 4, 1).unwrap();
    s.blit(2, 1, 0, 0, 8, 1, 0, 0, 4, 1, 255, 0, ALL);
    assert_eq!(red(&s, 2), [1, 3, 5, 7]);
    s.blit(2, 1, 0, 0, 8, 1, 4, 0, -4, 1, 255, 0, ALL);
    assert_eq!(red(&s, 2), [7, 5, 3, 1]);
    s.blit(2, 1, 0, 0, 8, 1, 0, 0, 3, 1, 255, 0, [1, 0, 2, 1]);
    assert_eq!(red(&s, 2), [7, 4, 7, 1]);
}

#[test]
fn cropped_and_offscreen_blits_preserve_relative_positions() {
    let mut s = Surfaces::new();
    ramp(&mut s, 1, 3, 2);
    s.resize(2, 4, 2).unwrap();
    s.blit(2, 1, -1, -1, 6, 4, 0, -1, 6, 4, 255, 1, ALL);
    assert_eq!(red(&s, 2), [0, 1, 2, 3, 0, 4, 5, 6]);
    s.blit(2, 1, 0, 0, 3, 2, -1, 2, 6, -2, 255, 0, [0, 0, 3, 2]);
    assert_eq!(red(&s, 2), [4, 5, 5, 3, 1, 2, 2, 6]);
    s.blit(2, 1, -1, 0, 4, 1, 0, 1, 8, 1, 255, 1, ALL);
    assert_eq!(red(&s, 2), [4, 5, 5, 3, 1, 2, 1, 1]);
}

#[test]
fn self_blit_reads_original_pixels_even_with_overlap_and_scaling() {
    let mut s = Surfaces::new();
    ramp(&mut s, 1, 4, 2);
    s.blit(1, 1, 0, 0, 3, 2, 1, 0, 3, 2, 255, 0, ALL);
    assert_eq!(red(&s, 1), [1, 1, 2, 3, 5, 5, 6, 7]);
    s.blit(1, 1, 2, 0, 2, 2, 4, 2, -4, -2, 255, 1, ALL);
    assert_eq!(red(&s, 1), [7, 7, 6, 6, 3, 3, 2, 2]);
}

#[test]
fn global_alpha_applies_to_colors_and_coverage() {
    let mut s = Surfaces::new();
    s.resize(1, 1, 1).unwrap();
    s.fill(1, 0, 0, 1, 1, 0xffff_ff80, 1);
    s.resize(2, 1, 1).unwrap();
    s.blit(2, 1, 0, 0, 1, 1, 0, 0, 1, 1, 128, 0, ALL);
    assert_eq!(s.rgba(2), [255, 255, 255, 64]);
    s.blit(2, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 5, ALL);
    assert_eq!(s.rgba(2), [0; 4]);
}

#[test]
fn extreme_coordinates_cannot_wrap_into_the_image() {
    let mut s = Surfaces::new();
    ramp(&mut s, 1, 4, 2);
    s.resize(2, 4, 2).unwrap();
    for i in [i32::MIN, i32::MAX] {
        s.fill(2, i, i, i, i, u32::MAX, 0);
        s.blit(2, 1, i, i, i, i, 2, 2, i, i, 255, 0, ALL);
        s.blit(2, 1, 0, 0, 4, 2, 0, 0, 4, 2, 255, 0, [i; 4]);
        s.blit(2, 1, 0, 0, i, i, i, i, i, i, 255, 0, ALL);
        assert_eq!(s.rgba(2), [0; 32]);
    }
    s.blit(2, 1, 0, 0, 0, 2, 0, 0, 0, 2, 255, 0, ALL);
    assert_eq!(s.rgba(2), [0; 32]);
}

#[test]
fn self_copy_matches_a_separate_source_for_clipped_and_reversed_crops() {
    let mut s = Surfaces::new();
    ramp(&mut s, 0, 8, 5);
    let original = s.rgba(0);
    for id in 1..=2 {
        s.resize(id, 8, 5).unwrap();
    }
    let mut seed = 193u32;
    let mut coordinate = || {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        ((seed >> 12) % 17) as i32 - 8
    };
    for _ in 0..2500 {
        let sx = coordinate() + 3;
        let sy = coordinate() + 2;
        let sw = coordinate();
        let sh = coordinate();
        let dx = coordinate() + 4;
        let dy = coordinate() + 3;
        let dw = coordinate();
        let dh = coordinate();
        let clip = [coordinate(), coordinate(), 7, 5];
        for id in 1..=2 {
            s.write_pixels(id, 0, 0, 8, 5, &original);
            let source = if id == 1 { id } else { 0 };
            s.blit(id, source, sx, sy, sw, sh, dx, dy, dw, dh, 191, 0, clip);
        }
        assert_eq!(s.rgba(1), s.rgba(2));
    }
}
