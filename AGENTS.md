# Instructions for AI agents

You are helping someone make things appear, live, inside a glitched Super Mario Bros. on their own computer. They may be a complete beginner: do the steps yourself, use plain words, and ask before you install anything.

If you are here to change this project's code instead, skip to the end.

## 1. Get it running

1. Check for Node 18 or newer with `node --version`. If it is missing, ask whether you may install it, from https://nodejs.org or the system's package manager.
2. Get the newest version from GitHub: `git clone https://github.com/hoodbroskillson/smb1-live-ace` in the user's home folder. If that folder is there from an earlier time, run `git pull --ff-only` in it. Without git, download and unpack https://github.com/hoodbroskillson/smb1-live-ace/archive/refs/heads/main.zip. Do not use another copy that you find or remember on this computer, unless the user names it.
3. In that folder, run `node ace.mjs open`. It starts the page in the background and opens http://localhost:8791 in its own Chrome or Edge window, where sound plays without a click. The window asks for the ROM once, even if a normal tab had it. The address is local even with the newest version, because agents cannot control the website.
   - If it says that another copy or an older version is running, tell the user which one. After their yes, run `node ace.mjs open --replace`. It ends what is on the page now.
   - If your sandbox blocks the network or local addresses, ask the user to approve the command.
   - If the page stops as soon as your command ends, run `node ace.mjs serve` in a terminal that stays open and ask the user to open the address.

There is nothing to build and no package to install.

## 2. Let the user add their ROM

Run `node ace.mjs call status` first. The page remembers a ROM from an earlier visit, so it may say "Ready" or that the run is on its way, and you can skip the next paragraph.

If it says that the ROM is missing, ask the user to drop their own, legally obtained copy of Super Mario Bros. (World) on the page. Only they can do this. Never look for a ROM online, link to one, or search their disk for one. The page rejects other versions and zip files, and says so.

Next, run `node ace.mjs call status wait_seconds=50 skip=true`. It waits for the glitch, which takes about 15 seconds the first time. Repeat it until it says "Ready". Leave out `skip=true` if the user wants to watch the run, which takes about a minute.

## 3. Make things appear

1. Run `node ace.mjs call guide` once and read it. It explains what the NES can show and how to program it.
2. Ask the user what they want to see, and whether they have a song to use. Offer an idea or two if they are unsure.
3. **Aim for stunning.** The result should be something people share: characters who speak, huge expressive faces, cuts on the beat, lip sync, captions, and a joke or a drop. **The NES makes every voice itself:** use `voice`, never a computer voice or a recording that you made. That is `play_show`, and it is the default for anything that is not a game. Beeps and a small static figure are not good enough. The guide explains how to draw, direct and check it.
4. Get something on screen within a minute or two with `draw`, because the user is watching the page. Tell them that the real one is coming. Then build the show with a script that composes the SVGs, and send it: `node ace.mjs call play_show @show.json`.
5. Look at the storyboard that comes back, redraw the weakest shots, and play it again. Do at least two rounds before you call it done.

   A quick picture is `node ace.mjs call draw @picture.json`:

   ```json
   { "svg": ["<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 240'>...</svg>"], "text": [{ "x": 10, "y": 3, "text": "HELLO" }] }
   ```
   The SVG is measured in pixels, but `x` and `y` of `text` are tile columns (0-31) and rows (0-29). For clean edges, line shapes up with the 8-pixel tile grid and move them 8 pixels at a time.
6. Each command prints the path of a picture of the NES screen, or of the storyboard. Every call overwrites the same file.
7. Tell the user it is on the page, that "Share on X" saves a video of it, and ask what they want next.

Put your JSON files in a temporary folder, not in the project. If you have the `mario` MCP tools, use those instead of the commands: they are the same.

| Tool | Arguments |
| --- | --- |
| `play_show` | `voice` (lines in ARPAbet, spoken by the NES) and `music` (as in `play_music`), or `audio` (path of the user's recording), `pictures` (SVGs by name), `timeline`, `bpm`, `first_beat`, `preview`. Sound and animation together |
| `hear` | `audio`. Tempo, loudness and voice of a recording, as numbers |
| `draw` | `svg` (list; 2 to 24 make an animation), `fps` (up to about 6 for big changes), `text`, `sprites` |
| `run_6502` | `source`: 6502 assembly with a `tick:` label, for games and smooth motion |
| `play_music` | `bpm`, `pulse1`, `pulse2`, `triangle`, `noise`, such as `C4:4 E4:4 R:2`; `noise` takes `K` `S` `H` `R`, such as `K:2 H:2`. No arguments stops the music |
| `press_buttons` | `buttons`, `frames`: tests a program |
| `screenshot`, `show_tiles` | none |
| `read_memory` | `address`, `length` |

Short arguments can go on the command line: `node ace.mjs call play_music bpm=120 "pulse1=C4:4 E4:4 G4:4"`.

## 4. Finish

Offer to connect the tool for good, so that new sessions have it from the start: `node ace.mjs setup claude` or `node ace.mjs setup chatgpt`. This changes the user's agent settings, so ask first. `node ace.mjs stop` ends the page.

## If something goes wrong

- **"The page is not open"**: run `node ace.mjs open` again.
- **The port is taken**: set the environment variable `ACE_PORT` to a free port for every command.
- **"Your program crashed"**: fix the program and send it again. The page recovers by itself.
- **An old version keeps opening**: another copy holds the port. `node ace.mjs open` says which one, and `--replace` switches.
- **No sound**: a normal browser tab stays silent until the user clicks on it. The window from `node ace.mjs open` does not.

## Working on the code

Plain JavaScript without dependencies. Restart `ace.mjs` after changing it; reload the page after changing `web/`. `node engine/check.mjs your.nes` checks the emulator, `node engine/talk-check.mjs` checks the timing of the speech program, and [engine/README.md](engine/README.md) covers building it. Never commit a ROM or a save state.
