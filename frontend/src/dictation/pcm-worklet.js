class Pcm16Processor extends AudioWorkletProcessor {
  constructor() {
    super()
    this._buffer = []
  }

  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true

    // Resample from AudioContext sampleRate to 16000 Hz
    const ratio = sampleRate / 16000
    for (let i = 0; i < input.length; i += ratio) {
      const sample = Math.max(-1, Math.min(1, input[Math.floor(i)]))
      this._buffer.push(sample < 0 ? sample * 0x8000 : sample * 0x7fff)
    }

    // ~250 ms at 16 kHz = 4000 samples
    if (this._buffer.length >= 4000) {
      const pcm = new Int16Array(this._buffer.splice(0, 4000))
      this.port.postMessage(pcm.buffer, [pcm.buffer])
    }
    return true
  }
}

registerProcessor('pcm16-processor', Pcm16Processor)
