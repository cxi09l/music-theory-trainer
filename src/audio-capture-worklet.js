/* audio-capture-worklet.js - AudioWorklet processor for microphone takes.
 *
 * Runs on the audio rendering thread, so every hop is cut at an exact sample
 * position no matter how busy the page is. Each hop posts either a copy of the
 * last `windowSize` samples (mode "samples", for pitch detection) or their RMS
 * (mode "energy", for clap onsets), stamped with `t`: milliseconds of audio
 * since the take started.
 *
 * Loaded by src/audio-input.js through audioWorklet.addModule().
 */
/* global AudioWorkletProcessor, registerProcessor, sampleRate */
class MttCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = options.processorOptions;
    this.mode = o.mode;
    this.hop = o.hopSize;
    this.ring = new Float32Array(o.windowSize);
    this.write = 0;
    this.untilHop = o.hopSize;
    this.frames = 0;
  }

  emit() {
    const n = this.ring.length;
    const t = (this.frames / sampleRate) * 1000;
    if (this.mode === "energy") {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += this.ring[i] * this.ring[i];
      this.port.postMessage({ t, energy: Math.sqrt(sum / n) });
      return;
    }
    const buf = new Float32Array(n);
    buf.set(this.ring.subarray(this.write));
    buf.set(this.ring.subarray(0, this.write), n - this.write);
    this.port.postMessage({ t, buf }, [buf.buffer]);
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.ring[this.write] = ch[i];
      if (++this.write === this.ring.length) this.write = 0;
      this.frames++;
      if (--this.untilHop === 0) {
        this.untilHop = this.hop;
        this.emit();
      }
    }
    return true;
  }
}

registerProcessor("mtt-capture", MttCaptureProcessor);
