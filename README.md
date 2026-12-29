# SMB1 live ACE

**Tell your AI agent what you want to see, and it appears live inside a glitched Super Mario Bros.**

![The game glitches in World 1-2, then shows a trumpet parade, a waving robot and a firefly game](web/clip.gif)

### [Try it in your browser](https://hoodbroskillson.github.io/smb1-live-ace/)

A glitch in World 1-2 makes the unmodified game run controller input as code. Your agent uses it to play whole shows with characters who speak, music videos with your own recordings, and to write small games, while you watch. Speedrunners call this arbitrary code execution, or ACE.

By [hoodbroskillson](https://github.com/hoodbroskillson) and Claude. Follow [@LazyChillZone on X](https://x.com/LazyChillZone) for more like this.

Like game history? Listen to [Indoor Moon: Video Game Documentaries](https://open.spotify.com/show/1yjvWqRyfih9kbIdaqekoe) on Spotify.

## Try it

The [website](https://hoodbroskillson.github.io/smb1-live-ace/) runs the glitch and three examples. There is nothing to install. You need your own, legally obtained copy of Super Mario Bros. (World). None is included. It stays in your browser.

## Use your own AI agent

Agents run on your computer, so this part does too. You add your ROM once more, because it opens its own copy of the page.

Paste this into Claude Code or Codex (Codex is also in the ChatGPT desktop app):

```text
Set up SMB1 live ACE for me: https://github.com/hoodbroskillson/smb1-live-ace
Read AGENTS.md in that repo and follow it.
```

Your agent does the rest and may ask you to approve a few steps. Chats on claude.ai and chatgpt.com can't do this, because they can't run things on your computer.

### Start it yourself

With [Node](https://nodejs.org) 18 or newer:

```text
npx --allow-git=root github:hoodbroskillson/smb1-live-ace
```

This opens the page. Drop your ROM on it and press an example; those need no agent. To give Claude Code or ChatGPT the tool in every new session, run the same command with `setup claude` or `setup chatgpt` at the end. For another MCP agent, use `setup` alone.

npm 12 and later only install from GitHub when told to, which is what `--allow-git=root` does. From a copy of this repository, use `node ace.mjs` instead.

## On the page

- **Skip to the glitch** saves you the 58-second run. Later visits start right after the glitch.
- **What should appear?** sends a request to your agent. First tell it "listen for prompts from the page".
- **Share on X** saves a video or a picture and opens a post for you to edit. You attach the file and press Post yourself.
- **Forget my ROM** deletes everything the page has kept in your browser.

## Would this work on a real NES?

It should, but we have only run it on RatNES, an emulator. The game receives nothing but controller input, which is all a real console would need. Two things make it hard:

- Hands can't do it. A device in the controller port would have to answer every read in time, up to 424 bytes per frame.
- Real consoles wake up in slightly different states, so the run could need several tries or some adjusting.

## How it works

1. The page plays a recorded run from power-on to World 1-2, where a memory glitch makes the game run controller input as code.
2. That input loads a 250-byte program, which stays in NES memory and takes orders from the controller port.
3. Your agent's pictures, music and code become those orders, about 130 bytes per frame.
4. For a show, a 474-byte player takes over. Its loop takes exactly one video frame. It reads 424 bytes from the controller port each time: 226 sound samples (13.6 kHz, 7 bits) and the changes for the next picture.
5. When characters speak, no recording is involved. Another player, 762 bytes, is a speech synthesizer: it gets only the shape of a mouth 60 times a second (11 numbers) and works out the voice from that inside the NES, 6,800 times a second. The music comes from the sound chip.

Pictures are built from the tiles already in the cartridge, so they look blocky. If an agent's program crashes, the emulator goes back to a copy of the console made just after the glitch.

The emulator is RatNES compiled to WebAssembly. It matches a native Windows build in picture, sound, memory and timing for all 4,200 frames of a test run. **Check this browser** on the page repeats that test. This build does not check RatNES's formal proofs.

On your computer, the page and its connector are only reachable from your own computer, and they refuse requests from other websites.

**Tested:** Windows, with Claude Code and with Codex from the ChatGPT desktop app. **Not tested:** Mac, Linux, phones, Firefox, Safari and a real NES.

[AGENTS.md](AGENTS.md) lists the tools, and [engine/README.md](engine/README.md) covers the code and building it.

## Credits

- **Emulator:** [RatNES](https://github.com/mikolalysenko/ratnes) by Mikola Lysenko, MIT ([license](web/RatNES-LICENSE.txt)).
- **Route to the glitch:** RatNES's `mario-3416` run. The first half of its World 1-1 is HappyLee's [TASVideos #1715](https://tasvideos.org/1715M), and its 1-2 mushroom was found with MrWint's smb-opt. RatNES's `runs/README.md` has the full credits.
- **Examples:** the parade plays the Grand March from Verdi's *Aida* (1871). ChatGPT made the robot and its tune.

## License

[MIT](LICENSE). The emulator and the recorded run come from RatNES, which has its own [MIT license](web/RatNES-LICENSE.txt).

Not affiliated with Nintendo.
