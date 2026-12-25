//! Deterministic native test driver. Replays have no access to the player's saves or speakers.
use crate::{Game, Player, Scripts};
use serde::Deserialize;
use serde_json::json;
use std::{ffi::OsString, fs, time::Instant};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Segment {
    frames: u32,
    #[serde(default)]
    keys: u32,
}

pub fn run<S: Scripts>(game: &Game, args: Vec<OsString>) -> Result<(), Box<dyn std::error::Error>> {
    let mut route = vec![Segment { frames: 1, keys: 0 }];
    let mut capture = None;
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        match arg.to_str() {
            Some("--replay") => {
                route = serde_json::from_slice(&fs::read(
                    args.next().ok_or("Expected replay JSON path")?,
                )?)?
            }
            Some("--capture") => capture = Some(args.next().ok_or("Expected PNG path")?),
            _ => return Err("Expected --replay <route.json> or --capture <new.png>".into()),
        }
    }
    let frames: u64 = route.iter().map(|s| s.frames as u64).sum();
    if !(1..=216000).contains(&frames)
        || route.len() > 4096
        || route.iter().any(|s| s.keys > 4095 || s.frames == 0)
    {
        return Err("Use 1 to 216000 frames, at most 4096 segments and 12-bit controls".into());
    }
    let mut buffer = vec![0u8; (game.width * game.height * 4) as usize];
    let start = Instant::now();
    let mut player = Player::<S>::open(game, true)?;
    let start = start.elapsed().as_secs_f64() * 1000.0;
    let mut samples = Vec::new();
    let mut checkpoints = Vec::new();
    let mut report_bytes = 0;
    for segment in route {
        for _ in 0..segment.frames {
            let start = Instant::now();
            player.frame(1.0 / 60.0, segment.keys, &mut buffer)?;
            samples.push(start.elapsed().as_secs_f64() * 1000.0);
        }
        let snapshot = player.snapshot()?;
        report_bytes += serde_json::to_vec(&snapshot)?.len();
        if report_bytes > 3 * 1024 * 1024 {
            return Err("Replay report too large. Use fewer segments.".into());
        }
        checkpoints.push(snapshot);
    }
    if let Some(path) = capture {
        let file = fs::File::create_new(path)?;
        let mut encoder = png::Encoder::new(file, game.width, game.height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header()?;
        writer.write_image_data(&buffer)?;
        writer.finish()?;
    }
    samples.sort_unstable_by(f64::total_cmp);
    println!(
        "{}",
        json!({"frames":frames,"checkpoints":checkpoints,"surfaceBytes":player.host.surfaces.borrow().bytes(),
        "startMs":start,"medianMs":samples[samples.len()/2],"p95Ms":samples[samples.len()*95/100],"maxMs":samples.last()})
    );
    Ok(())
}
