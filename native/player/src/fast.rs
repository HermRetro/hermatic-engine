//! The fast player. V8 compiles the scripts.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

fn main() -> Result<(), String> {
    hermatic_player::run::<hermatic_player::V8>()
}
