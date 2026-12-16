#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
mod graphics;
mod replay;
mod storage;
mod vm;

use serde::Deserialize;
use std::{env, fs, path::PathBuf};

#[derive(Deserialize)]
struct Game {
    format: u32,
    id: String,
    title: String,
    width: u32,
    height: u32,
    source: String,
}

fn load(path: PathBuf) -> Result<Game, String> {
    let data = fs::read(path).map_err(|_| "Cannot open game.hpk beside the player")?;
    let game: Game =
        serde_json::from_slice(&data).map_err(|e| format!("Invalid game package: {e}"))?;
    if game.format != 1
        || game.id.is_empty()
        || game.id.len() > 96
        || !game
            .id
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        || !(1..=2048).contains(&game.width)
        || !(1..=2048).contains(&game.height)
    {
        return Err("Invalid game ID, resolution or package version".into());
    }
    Ok(game)
}

fn main() -> Result<(), String> {
    let mut args = env::args_os().skip(1).peekable();
    if args.peek().is_some_and(|a| a == "--host-api") {
        println!("hermatic-runtime-1");
        return Ok(());
    }
    let path = if args.peek().is_some_and(|a| a == "--game") {
        args.next();
        args.next().ok_or("Expected a trusted .hpk file")?.into()
    } else {
        let exe = env::current_exe().map_err(|e| e.to_string())?;
        if cfg!(target_os = "macos")
            && exe
                .parent()
                .is_some_and(|dir| dir.ends_with("Contents/MacOS"))
        {
            exe.with_file_name("../Resources/game.hpk")
        } else {
            exe.with_file_name("game.hpk")
        }
    };
    let game = load(path)?;
    if args.peek().is_some() {
        return replay::run(&game, args.collect()).map_err(|e| e.to_string());
    }
    let player = vm::Player::open(&game, env::var("HERMATIC_HIDDEN").as_deref() == Ok("1"))?;
    hermatic_display::run(
        &game.title,
        game.width,
        game.height,
        move |dt, keys, buffer| player.frame(dt, keys, buffer),
    )
}
