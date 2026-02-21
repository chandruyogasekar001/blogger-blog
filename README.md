# Magenta.js AI Music App

A browser-based JavaScript app that uses **Magenta.js** (`MusicRNN`) to generate an AI melody from a seed and turns your **input lyrics** into a singable song-like output.

- Melody generation: Magenta MusicRNN
- Playback: Tone.js synth
- Lyrics vocalization: Browser SpeechSynthesis API

## Run

```bash
npm start
```

Then open http://localhost:4173.

## Usage

1. Click **Load Model** (first load can take time).
2. Enter your lyrics in the textarea.
3. Adjust creativity and sequence length.
4. Click **Generate Melody**.
5. Click **Play Song** to hear melody + generated lyric singing.
6. Click **Download MIDI** to save the generated music as a `.mid` file.

> Note: Lyric singing quality depends on your browser's built-in speech voices.
