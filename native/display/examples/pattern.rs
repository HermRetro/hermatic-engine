//! Three saturated color bars and a moving one-pixel marker.
fn main() -> Result<(), String> {
    let mut count = 0;
    hermatic_display::run(
        "Hermatic display test",
        320,
        180,
        move |dt, keys, pixels| {
            assert!((0.0..=0.1).contains(&dt));
            assert_eq!(pixels.len(), 320 * 180 * 4);
            for (i, pixel) in pixels.as_chunks_mut::<4>().0.iter_mut().enumerate() {
                let x = i % 320;
                pixel.copy_from_slice(&[0, 0, 0, 255]);
                pixel[x * 3 / 320] = 255;
                if x == count {
                    pixel.fill(255);
                }
            }
            if keys & (1 << 8) != 0 {
                return Err("Test interrupted".into());
            }
            count = (count + 1) % 320;
            Ok(())
        },
    )
}
