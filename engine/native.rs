//! Reference run: native ROM ROUTE STREAM FRAMES OUT
//! STREAM is what the live queue holds at the start. Writes one little-endian u64 digest per frame.
#[path = "target/wav.rs"] mod wav;
#[path = "core.rs"] mod show;
use std::{env, fs};
fn main() {
    let a: Vec<String> = env::args().collect();
    let mut s = show::Show::new(&fs::read(&a[1]).unwrap(), &fs::read(&a[2]).unwrap()).expect("bad ROM or route");
    s.queue.extend(fs::read(&a[3]).unwrap());
    let n: usize = a[4].parse().unwrap();
    let mut out = Vec::with_capacity(n * 8);
    for _ in 0..n {
        s.frame();
        out.extend_from_slice(&s.digest().to_le_bytes());
    }
    fs::write(&a[5], out).unwrap();
    println!("{n} frames, {} cycles, pc {:04x}, events {:?}, {} bytes left", s.cycle, s.nes.cpu.pc, s.events(), s.queue.len());
}
