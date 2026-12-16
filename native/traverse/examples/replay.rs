//! Native parity runner. Each line is a mode, four body fields and controls.
use std::io::{self, BufRead};

fn main() {
    for line in io::stdin().lock().lines() {
        let line = line.unwrap();
        let mut fields = line.split_whitespace();
        let mode = fields.next().unwrap().parse().unwrap();
        let mut values = fields.map(|n| n.parse::<f64>().unwrap());
        let state = values.by_ref().take(4).collect();
        println!(
            "{:?}",
            hermatic_traverse::step(mode, state, values.collect())
        );
    }
}
