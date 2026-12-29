//! Plain C-style exports for web/worker.js. One console per module instance.
#[path = "target/wav.rs"] mod wav;
#[path = "core.rs"] mod show;
use show::Show;
static mut SHOW: Option<Show> = None;
fn s() -> &'static mut Show { unsafe { (*core::ptr::addr_of_mut!(SHOW)).as_mut().unwrap() } }

#[no_mangle] pub extern "C" fn alloc(n: usize) -> *mut u8 { Box::leak(vec![0u8; n].into_boxed_slice()).as_mut_ptr() }
#[no_mangle] pub unsafe extern "C" fn boot(rom: *const u8, n: usize, script: *const u8, m: usize) -> u32 {
    let made = Show::new(core::slice::from_raw_parts(rom, n), core::slice::from_raw_parts(script, m));
    let ok = made.is_some();
    *core::ptr::addr_of_mut!(SHOW) = made;
    ok as u32
}
#[no_mangle] pub extern "C" fn frame() { s().frame() }
#[no_mangle] pub unsafe extern "C" fn push(b: *const u8, n: usize) { s().queue.extend(core::slice::from_raw_parts(b, n)) }
#[no_mangle] pub extern "C" fn waiting() -> usize { s().queue.len() }
#[no_mangle] pub extern "C" fn reads() -> u32 { s().reads as u32 }
#[no_mangle] pub extern "C" fn live() -> u32 { s().live() as u32 }
#[no_mangle] pub extern "C" fn keep() { s().keep() }
#[no_mangle] pub extern "C" fn back() -> u32 { s().back() as u32 }
#[no_mangle] pub extern "C" fn pixels() -> *const u8 { s().pixels.as_ptr() }
#[no_mangle] pub extern "C" fn audio() -> *const i16 { s().audio().as_ptr() }
#[no_mangle] pub extern "C" fn audio_len() -> usize { s().audio().len() }
#[no_mangle] pub extern "C" fn ram() -> *const u8 { s().nes.ram.as_ptr() }
#[no_mangle] pub extern "C" fn pc() -> u32 { s().nes.cpu.pc as u32 }
#[no_mangle] pub extern "C" fn frames() -> u32 { s().nes.frames() as u32 }
#[no_mangle] pub extern "C" fn sent() -> u32 { s().events().0 as u32 }
#[no_mangle] pub extern "C" fn total() -> u32 { s().events().1 as u32 }
#[no_mangle] pub extern "C" fn digest() -> u64 { s().digest() }
