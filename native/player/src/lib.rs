//! The desktop player. Its two programs differ only in the engine that runs the scripts.
mod host;
#[cfg(feature = "small")]
mod quickjs;
mod replay;
mod storage;
#[cfg(feature = "fast")]
mod v8;

#[cfg(feature = "small")]
pub use self::quickjs::QuickJs;
#[cfg(feature = "fast")]
pub use self::v8::V8;

use host::Host;
use serde::Deserialize;
use std::{env, fs, path::PathBuf, rc::Rc, time::Duration};

/// How long the scripts may take before the player gives up on them.
const START: Duration = Duration::from_secs(15);
const FRAME: Duration = Duration::from_secs(5);
/// What the scripts may keep in memory. The surfaces have a budget of their own.
const MEMORY: usize = 512 * 1024 * 1024;

/// One script engine per game. No browser, Node.js, module loader or arbitrary file access.
pub trait Scripts: Sized {
    /// Installs the host functions and runs the game's script.
    fn open(source: &str, host: Rc<Host>) -> Result<Self, String>;
    /// Calls `__frame`, then the promises it left. Returns the surface to show.
    fn frame(&mut self, elapsed: f64, keys: u32) -> Result<u32, String>;
    /// What the game says about itself, as JSON.
    fn inspect(&mut self) -> Result<String, String>;
}

const INSPECT: &str = "JSON.stringify(globalThis.__inspect?.() ?? {})";

struct Player<S> {
    scripts: S,
    host: Rc<Host>,
    capture: bool,
}

impl<S: Scripts> Player<S> {
    fn open(game: &Game, headless: bool) -> Result<Self, String> {
        let host = Rc::new(Host::open(&game.id, headless));
        Ok(Self {
            scripts: S::open(&game.source, host.clone())?,
            host,
            capture: headless,
        })
    }

    fn frame(&mut self, elapsed: f64, keys: u32, buffer: &mut [u8]) -> Result<(), String> {
        let id = self.scripts.frame(elapsed, keys)?;
        let surfaces = self.host.surfaces.borrow();
        if self.capture {
            surfaces.output(id, buffer);
        } else {
            surfaces.present(id, buffer);
        }
        Ok(())
    }

    fn snapshot(&mut self) -> Result<serde_json::Value, String> {
        serde_json::from_str(&self.scripts.inspect()?).map_err(|e| e.to_string())
    }
}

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

pub fn run<S: Scripts + 'static>() -> Result<(), String> {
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
        return replay::run::<S>(&game, args.collect()).map_err(|e| e.to_string());
    }
    let mut player = Player::<S>::open(&game, env::var("HERMATIC_HIDDEN").as_deref() == Ok("1"))?;
    hermatic_display::run(
        &game.title,
        game.width,
        game.height,
        move |dt, keys, buffer| player.frame(dt, keys, buffer),
    )
}
