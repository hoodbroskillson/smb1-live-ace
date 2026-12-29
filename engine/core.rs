//! The console plus the controller script. Built natively and for the browser from this one file.
use std::collections::VecDeque;
use nes::{Input, Nes, Output, PowerOn};
use crate::wav;

pub struct Show {
    pub nes: Nes,
    movie: movie::Movie,
    out: Output,
    mix: wav::Resampler,
    event: usize,
    pub cycle: u64,
    pads: [u8; 2],
    /// Bytes waiting for the program inside the NES. One goes out on pad 1 each time it reads the controller.
    pub queue: VecDeque<u8>,
    /// How many controller reads the live stream has answered.
    pub reads: u64,
    snap: Option<(Vec<u8>, u64, [u8; 2])>,
    pub pixels: Vec<u8>,
}

impl Show {
    pub fn new(rom: &[u8], script: &[u8]) -> Option<Show> {
        let nes = Nes::power_on(cart::parse(rom).ok()?, PowerOn::default()).ok()?;
        let mut out = Output::new();
        out.want_audio = true;
        Some(Show {
            nes, movie: movie::rnm::parse(script).ok()?, out,
            mix: wav::Resampler::new(236250000, 11, 12), // NTSC crystal and CPU divider
            event: 0, cycle: 0, pads: [0, 0], queue: VecDeque::new(), reads: 0, snap: None, pixels: vec![0; 61440],
        })
    }
    pub fn events(&self) -> (usize, usize) { (self.event, self.movie.events.len()) }
    /// The scripted takeover is over: the queue now answers every controller read.
    pub fn live(&self) -> bool {
        self.event == self.movie.events.len() && self.movie.events.last().map_or(true, |e| self.cycle > e.cycle + 114)
    }
    pub fn audio(&self) -> &[i16] { &self.mix.samples }

    /// Runs one video frame. The game only ever receives controller input: first the script, then the queue.
    pub fn frame(&mut self) {
        self.mix.samples.clear();
        let at = self.nes.frames();
        if self.event == 0 { self.pads = self.movie.frames.get(at as usize).map(|f| f.pads).unwrap_or([0, 0]); }
        while self.nes.frames() == at {
            if let Some(e) = self.movie.events.get(self.event) {
                if e.cycle == self.cycle { self.pads = e.pads; self.event += 1; }
            }
            let live = self.live();
            // The console shifts A out first; the program reads the high bit first. An empty queue reads as 0.
            if live { self.pads = [self.queue.front().map_or(0, |b| b.reverse_bits()), 0]; }
            let high = self.nes.ports.out_strobe;
            self.nes.cycle(Input { pads: self.pads, reset: false }, &mut self.out);
            self.cycle += 1;
            if live && high && !self.nes.ports.out_strobe { self.queue.pop_front(); self.reads += 1; }
        }
        for l in self.out.audio.drain(..) { self.mix.push(l.pulse1, l.pulse2, l.triangle, l.noise, l.dmc, 0); }
        for (d, &p) in self.pixels.iter_mut().zip(&self.out.video.pixels) { *d = (p & 63) as u8; }
    }

    /// Remembers the console right after the takeover, so a crashed program does not cost the viewer the whole run.
    pub fn keep(&mut self) {
        let mut b = Vec::new();
        self.nes.save(&mut b);
        self.snap = Some((b, self.cycle, self.pads));
    }
    pub fn back(&mut self) -> bool {
        let Some((b, cycle, pads)) = &self.snap else { return false };
        if self.nes.restore(b).is_err() { return false; }
        self.cycle = *cycle;
        self.pads = *pads;
        self.queue.clear();
        true
    }

    /// FNV-1a of everything a viewer or the program could notice after a frame:
    /// picture, sound, work RAM, video RAM, program counter and cycle count.
    pub fn digest(&self) -> u64 {
        let mut h = 0xcbf29ce484222325u64;
        let mut add = |b: u8| h = (h ^ b as u64).wrapping_mul(0x100000001b3);
        for &b in &self.pixels { add(b); }
        for s in &self.mix.samples { for b in s.to_le_bytes() { add(b); } }
        for &b in self.nes.ram.iter() { add(b); }
        for &b in self.nes.ppu.ciram.iter() { add(b); }
        for b in self.nes.cpu.pc.to_le_bytes() { add(b); }
        for b in self.cycle.to_le_bytes() { add(b); }
        h
    }
}
