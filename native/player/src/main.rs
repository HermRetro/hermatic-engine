//! The small player. QuickJS interprets the scripts.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

fn main() -> Result<(), String> {
    hermatic_player::run::<hermatic_player::QuickJs>()
}
