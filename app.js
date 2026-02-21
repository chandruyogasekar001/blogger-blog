const checkpointUrl = 'https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/basic_rnn';

const initBtn = document.getElementById('initBtn');
const generateBtn = document.getElementById('generateBtn');
const playBtn = document.getElementById('playBtn');
const stopBtn = document.getElementById('stopBtn');
const downloadBtn = document.getElementById('downloadBtn');
const statusEl = document.getElementById('status');
const tempInput = document.getElementById('temperature');
const tempValue = document.getElementById('tempValue');
const stepsSelect = document.getElementById('steps');
const lyricsInput = document.getElementById('lyrics');

let model;
let generatedSequence;
let synth;
let isPlaying = false;
let stopTimer;

const seedSequence = {
  notes: [
    { pitch: 60, startTime: 0.0, endTime: 0.5 },
    { pitch: 62, startTime: 0.5, endTime: 1.0 },
    { pitch: 64, startTime: 1.0, endTime: 1.5 },
    { pitch: 67, startTime: 1.5, endTime: 2.0 },
  ],
  totalTime: 2.0,
};

function setStatus(msg) {
  statusEl.textContent = msg;
}

function parseLyrics() {
  return lyricsInput.value
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}\p{N}'-]/gu, ''))
    .filter(Boolean);
}

function buildLyricMap(notes, words) {
  if (!words.length) return [];

  return notes
    .slice()
    .sort((a, b) => a.startTime - b.startTime)
    .map((note, index) => ({
      ...note,
      lyric: words[index % words.length],
    }));
}

function sequenceToString(sequence, lyricMap) {
  const preview = lyricMap
    .slice(0, 16)
    .map((n) => `${n.lyric} -> pitch ${n.pitch} @ ${n.startTime.toFixed(2)}s`)
    .join('\n');

  return `Generated ${sequence.notes.length} notes and mapped ${lyricMap.length} lyric syllables.\nFirst pairs:\n${preview || 'none'}`;
}

async function loadModel() {
  initBtn.disabled = true;
  setStatus('Loading Magenta model... (first time can take a while)');

  try {
    model = new mm.MusicRNN(checkpointUrl);
    await model.initialize();

    generateBtn.disabled = false;
    setStatus('Model ready. Add lyrics and click "Generate Melody" to build your song.');
  } catch (error) {
    setStatus(`Failed to load model: ${error.message}`);
    initBtn.disabled = false;
  }
}

async function generateMelody() {
  if (!model) return;

  const words = parseLyrics();
  if (!words.length) {
    setStatus('Please enter lyrics before generating.');
    return;
  }

  generateBtn.disabled = true;
  playBtn.disabled = true;
  stopBtn.disabled = true;
  downloadBtn.disabled = true;

  const steps = Number(stepsSelect.value);
  const temperature = Number(tempInput.value);

  setStatus(`Generating ${steps} steps at temperature ${temperature} from your lyrics...`);

  try {
    const quantizedSeed = mm.sequences.quantizeNoteSequence(seedSequence, 4);
    const continuation = await model.continueSequence(quantizedSeed, steps, temperature);

    generatedSequence = mm.sequences.unquantizeSequence(continuation, 120);
    generatedSequence.lyricMap = buildLyricMap(generatedSequence.notes, words);

    playBtn.disabled = false;
    stopBtn.disabled = false;
    downloadBtn.disabled = false;

    setStatus(sequenceToString(generatedSequence, generatedSequence.lyricMap));
  } catch (error) {
    setStatus(`Generation failed: ${error.message}`);
  } finally {
    generateBtn.disabled = false;
  }
}



function downloadMelody() {
  if (!generatedSequence) return;

  try {
    const midi = mm.sequenceProtoToMidi(generatedSequence);
    const blob = new Blob([midi], { type: 'audio/midi' });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    anchor.href = url;
    anchor.download = `magenta-song-${timestamp}.mid`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    URL.revokeObjectURL(url);
    setStatus(`${statusEl.textContent}
MIDI file downloaded.`);
  } catch (error) {
    setStatus(`Download failed: ${error.message}`);
  }
}

function singLyrics(lyricMap) {
  if (!('speechSynthesis' in window)) {
    setStatus(`${statusEl.textContent}\n\nSpeech Synthesis not available in this browser. Playing melody only.`);
    return;
  }

  lyricMap.forEach((note) => {
    const timeoutMs = Math.max(0, note.startTime * 1000);
    window.setTimeout(() => {
      if (!isPlaying) return;
      const utterance = new SpeechSynthesisUtterance(note.lyric);
      utterance.rate = 1;
      utterance.pitch = Math.min(2, Math.max(0.2, (note.pitch - 40) / 40));
      utterance.volume = 0.75;
      window.speechSynthesis.speak(utterance);
    }, timeoutMs);
  });
}

async function playMelody() {
  if (!generatedSequence || isPlaying) return;

  await Tone.start();
  synth = synth ?? new Tone.PolySynth(Tone.Synth).toDestination();

  Tone.Transport.stop();
  Tone.Transport.cancel();

  generatedSequence.notes.forEach((note) => {
    const duration = Math.max(0.1, note.endTime - note.startTime);
    Tone.Transport.schedule((time) => {
      synth.triggerAttackRelease(Tone.Frequency(note.pitch, 'midi'), duration, time, 0.7);
    }, note.startTime);
  });

  Tone.Transport.start();
  isPlaying = true;

  singLyrics(generatedSequence.lyricMap ?? []);

  const totalDuration = generatedSequence.totalTime || Math.max(...generatedSequence.notes.map((n) => n.endTime), 0);
  clearTimeout(stopTimer);
  stopTimer = window.setTimeout(() => {
    if (isPlaying) {
      stopMelody(true);
    }
  }, totalDuration * 1000 + 250);

  setStatus(`${statusEl.textContent}\n\nPlaying generated song...`);
}

function stopMelody(autoEnded = false) {
  Tone.Transport.stop();
  Tone.Transport.cancel();
  window.speechSynthesis?.cancel();
  clearTimeout(stopTimer);
  isPlaying = false;
  setStatus(`${statusEl.textContent}\n${autoEnded ? 'Song ended.' : 'Stopped.'}`);
}

tempInput.addEventListener('input', () => {
  tempValue.textContent = tempInput.value;
});

initBtn.addEventListener('click', loadModel);
generateBtn.addEventListener('click', generateMelody);
playBtn.addEventListener('click', playMelody);
stopBtn.addEventListener('click', () => stopMelody(false));
downloadBtn.addEventListener('click', downloadMelody);
