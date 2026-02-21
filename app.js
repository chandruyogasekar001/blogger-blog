const statusEl = document.getElementById("status");
const lyricsEl = document.getElementById("lyrics");
const previewEl = document.getElementById("preview");
const generateBtn = document.getElementById("generate");
const playBtn = document.getElementById("play");
const stopBtn = document.getElementById("stop");
const downloadBtn = document.getElementById("download");
const lengthMinutesEl = document.getElementById("lengthMinutes");
const instrumentListEl = document.getElementById("instrumentList");
const allInstrumentsEl = document.getElementById("allInstruments");

const INSTRUMENTS = [
  "Synth",
  "AMSynth",
  "FMSynth",
  "MonoSynth",
  "DuoSynth",
  "MembraneSynth",
  "MetalSynth",
  "PluckSynth",
];

const rnn = new mm.MusicRNN(
  "https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/basic_rnn"
);

let generatedSequence = null;
let part = null;
let synths = [];
let recorder = null;

function updateStatus(message) {
  statusEl.textContent = message;
}

function tokenizeLyrics(text) {
  return text
    .replace(/\n/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
}

function buildSeedFromLyrics(tokens) {
  if (!tokens.length) {
    return {
      notes: [
        { pitch: 60, quantizedStartStep: 0, quantizedEndStep: 2 },
        { pitch: 64, quantizedStartStep: 2, quantizedEndStep: 4 },
        { pitch: 67, quantizedStartStep: 4, quantizedEndStep: 6 },
      ],
      quantizationInfo: { stepsPerQuarter: 4 },
      totalQuantizedSteps: 8,
    };
  }

  const notes = tokens.slice(0, 8).map((token, i) => {
    const hash = [...token].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
    return {
      pitch: 48 + (hash % 24),
      quantizedStartStep: i * 2,
      quantizedEndStep: i * 2 + 2,
    };
  });

  return {
    notes,
    quantizationInfo: { stepsPerQuarter: 4 },
    totalQuantizedSteps: Math.max(8, notes.length * 2),
  };
}

function getTargetLengthMinutes() {
  const raw = Number(lengthMinutesEl.value);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  return Math.min(10, Math.max(1, Math.round(raw)));
}

function getTargetSteps(minutes) {
  const bpm = 92;
  const secondsPerQuarter = 60 / bpm;
  const secondsPerStep = secondsPerQuarter / 4;
  return Math.floor((minutes * 60) / secondsPerStep);
}

async function buildLongContinuation(seed, targetTotalSteps, temperature) {
  let combined = seed;
  let safety = 0;

  while (combined.totalQuantizedSteps < targetTotalSteps && safety < 80) {
    const remaining = targetTotalSteps - combined.totalQuantizedSteps;
    const chunkSteps = Math.min(128, remaining);
    const continuation = await rnn.continueSequence(combined, chunkSteps, temperature);
    combined = mm.sequences.concatenate([combined, continuation]);
    safety += 1;
  }

  return combined;
}

function buildPreview(tokens, sequence) {
  const lyricWords = tokens.length ? tokens : ["la", "la", "la"];
  previewEl.innerHTML = "";

  sequence.notes.forEach((note, index) => {
    const li = document.createElement("li");
    const word = lyricWords[index % lyricWords.length];
    li.textContent = `Word: "${word}" → MIDI note ${note.pitch}`;
    previewEl.appendChild(li);
  });
}

function getSelectedInstruments() {
  const checked = [...document.querySelectorAll(".instrument-checkbox:checked")].map((el) => el.value);
  return checked.length ? checked : ["Synth"];
}

function createInstrument(name) {
  if (name === "PluckSynth") return new Tone.PluckSynth().toDestination();
  if (name === "MembraneSynth") return new Tone.MembraneSynth().toDestination();
  if (name === "MetalSynth") return new Tone.MetalSynth().toDestination();
  if (name === "MonoSynth") return new Tone.MonoSynth().toDestination();
  if (name === "AMSynth") return new Tone.PolySynth(Tone.AMSynth).toDestination();
  if (name === "FMSynth") return new Tone.PolySynth(Tone.FMSynth).toDestination();
  if (name === "DuoSynth") return new Tone.PolySynth(Tone.DuoSynth).toDestination();
  return new Tone.PolySynth(Tone.Synth).toDestination();
}

function stopPlayback() {
  if (part) {
    part.dispose();
    part = null;
  }

  synths.forEach((synth) => synth.dispose());
  synths = [];

  Tone.Transport.stop();
  Tone.Transport.cancel();
}

function startTransportPlayback() {
  const notesWithTime = generatedSequence.notes.map((note) => {
    const start = note.quantizedStartStep / 4;
    const duration = Math.max(0.2, (note.quantizedEndStep - note.quantizedStartStep) / 4);
    return {
      time: start,
      pitch: Tone.Frequency(note.pitch, "midi").toNote(),
      duration,
    };
  });

  const selected = getSelectedInstruments();
  synths = selected.map(createInstrument);

  part = new Tone.Part((time, value) => {
    synths.forEach((instrument) => instrument.triggerAttackRelease(value.pitch, value.duration, time));
  }, notesWithTime).start(0);

  Tone.Transport.bpm.value = 92;
  Tone.Transport.start();

  return notesWithTime.length
    ? Math.max(...notesWithTime.map((entry) => entry.time + entry.duration))
    : 0;
}

function buildInstrumentsUI() {
  instrumentListEl.innerHTML = "";

  INSTRUMENTS.forEach((name, index) => {
    const label = document.createElement("label");
    label.className = "instrument-item";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.className = "instrument-checkbox";
    if (index === 0) input.checked = true;

    input.addEventListener("change", () => {
      const allChecked = [...document.querySelectorAll(".instrument-checkbox")].every((cb) => cb.checked);
      allInstrumentsEl.checked = allChecked;
    });

    const text = document.createElement("span");
    text.textContent = name;

    label.append(input, text);
    instrumentListEl.appendChild(label);
  });

  allInstrumentsEl.addEventListener("change", () => {
    const checked = allInstrumentsEl.checked;
    document.querySelectorAll(".instrument-checkbox").forEach((cb) => {
      cb.checked = checked;
    });
  });
}

async function initModel() {
  buildInstrumentsUI();
  updateStatus("Loading Magenta.js model...");
  try {
    await rnn.initialize();
    updateStatus("Model loaded. Enter lyrics, choose instruments, and generate.");
  } catch (error) {
    updateStatus(`Failed to load model: ${error.message}`);
    generateBtn.disabled = true;
  }
}

async function generateSong() {
  const tokens = tokenizeLyrics(lyricsEl.value);
  const minutes = getTargetLengthMinutes();
  const targetSteps = getTargetSteps(minutes);

  updateStatus(`Generating up to ${minutes} minute(s) of melody...`);
  generateBtn.disabled = true;

  try {
    const seed = buildSeedFromLyrics(tokens);
    generatedSequence = await buildLongContinuation(seed, targetSteps, 1.1);

    buildPreview(tokens, generatedSequence);
    playBtn.disabled = false;
    stopBtn.disabled = false;
    downloadBtn.disabled = false;

    const approxDurationSec = ((generatedSequence.totalQuantizedSteps || 0) / 4) * (60 / 92);
    updateStatus(`Generated ${generatedSequence.notes.length} notes (~${Math.round(approxDurationSec)}s).`);
  } catch (error) {
    updateStatus(`Generation failed: ${error.message}`);
  } finally {
    generateBtn.disabled = false;
  }
}

async function playSong() {
  if (!generatedSequence) return;

  await Tone.start();
  stopPlayback();
  startTransportPlayback();
  updateStatus("Playing generated song...");
}

async function downloadSong() {
  if (!generatedSequence) return;

  await Tone.start();
  stopPlayback();

  recorder = new Tone.Recorder();
  Tone.Destination.connect(recorder);

  const totalSeconds = startTransportPlayback();
  updateStatus("Recording audio for download...");

  recorder.start();

  setTimeout(async () => {
    try {
      const recording = await recorder.stop();
      const url = URL.createObjectURL(recording);
      const a = document.createElement("a");
      a.href = url;
      a.download = `generated-song-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      updateStatus("Download ready (webm audio file).");
    } catch (error) {
      updateStatus(`Download failed: ${error.message}`);
    }
  }, Math.max(800, (totalSeconds + 0.5) * 1000));
}

generateBtn.addEventListener("click", generateSong);
playBtn.addEventListener("click", playSong);
stopBtn.addEventListener("click", () => {
  stopPlayback();
  updateStatus("Playback stopped.");
});
downloadBtn.addEventListener("click", downloadSong);

initModel();
