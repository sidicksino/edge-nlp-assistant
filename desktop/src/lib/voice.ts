import { rawFetch } from "@/lib/backend";

/**
 * Voice questions (v0.2). The microphone is recorded here, in the app, and the sound is
 * sent only to the local engine on 127.0.0.1 (whisper.cpp). Nothing goes to the internet:
 * the browser's own speech recognition (webkitSpeechRecognition) is not used on purpose,
 * because it sends the voice to Google or Apple.
 */

export const MAX_SECONDS = 60;
const RATE = 16000; // what Whisper expects

export type Recording = {
  stop: () => Promise<Blob>;
  cancel: () => void;
  level: () => number;
  /** Seconds recorded so far. */
  seconds: () => number;
  /** The audio so far as WAV, while still recording (for the live text). */
  snapshot: () => Blob;
};

/** Start recording from the default microphone. Throws if access is refused. */
export async function startRecording(): Promise<Recording> {
  void rawFetch("/transcribe/warm", { method: "POST" }).catch(() => {}); // load Whisper while you speak
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  // ScriptProcessor is old but works in every web view (WebKit on macOS, WebView2 on Windows).
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  let last = 0;
  node.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(input));
    let peak = 0;
    for (let i = 0; i < input.length; i += 16) peak = Math.max(peak, Math.abs(input[i]));
    last = peak;
  };
  source.connect(node);
  node.connect(ctx.destination); // needed for onaudioprocess to run; the output is silent

  const close = () => {
    node.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
  };

  const wavSoFar = () => toWav(resample(join(chunks), ctx.sampleRate, RATE), RATE);
  return {
    level: () => last,
    seconds: () => chunks.reduce((n, c) => n + c.length, 0) / ctx.sampleRate,
    snapshot: wavSoFar,
    cancel: close,
    stop: async () => {
      const wav = wavSoFar();
      close();
      return wav;
    },
  };
}

/** Send the recording to the local engine and get the text back. */
export async function transcribe(wav: Blob): Promise<{ text: string; seconds: number }> {
  const form = new FormData();
  form.append("audio", wav, "question.wav");
  const res = await rawFetch("/transcribe", { method: "POST", body: form });
  return (await res.json()) as { text: string; seconds: number };
}

function join(chunks: Float32Array[]): Float32Array {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Linear resampling, e.g. 48 kHz -> 16 kHz (the microphone's rate depends on the computer). */
function resample(input: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return input;
  const n = Math.max(1, Math.round((input.length * to) / from));
  const out = new Float32Array(n);
  const step = (input.length - 1) / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const x = i * step;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, input.length - 1);
    out[i] = input[i0] + (input[i1] - input[i0]) * (x - i0);
  }
  return out;
}

/** 16-bit PCM mono WAV. */
function toWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true); // bytes per second
  v.setUint16(32, 2, true); // bytes per sample
  v.setUint16(34, 16, true); // bits
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
