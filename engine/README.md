# Building the emulator part

Run these from the project folder. You need Python, a RatNES checkout at `a9a27f9`, and Rust with the `wasm32-unknown-unknown` target (built with 1.101.0, on Windows).

    set RATNES=path\to\ratnes
    set RUST_TC=path\to\rust\toolchain
    python engine/build.py
    node engine/check.mjs --stream stream.bin
    engine\native.exe your.nes web\route.rnm stream.bin 4200 web\expected.bin

`web/monitor.js` is the program inside the NES, `web/feeder.js` decides what is sent each frame, `web/film.js` is the player for shows with sound, `web/sound.js` prepares and measures recordings, `web/encode.js` turns pictures into tiles, `web/asm.js` is the assembler, `web/examples.js` holds the examples and `ace.mjs` is the connector. `engine/font.py` draws the page's pixel font.

Every push to `main` puts the `web` folder on the website. There the page hides everything that needs the connector.

