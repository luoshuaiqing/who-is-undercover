// A browser double at the Web Speech API boundary. Tests drive motor events
// and recognition results, without turning on the test machine's microphone.
export function speechSample({ denied = false, support = true, local = true, silent = false, noLocalControl = false } = {}) {
  let active, speaking;
  const samples = window.sample = {
    starts: [], speech: [], cancellations: 0, collisions: 0,
    get listening() { return Boolean(active); },
    get playing() { return speaking?.text || ''; },
    input(text, final = true) {
      const result = [{ transcript: text }];
      result.isFinal = final;
      active?.onresult?.({ resultIndex: 0, results: [result] });
    },
    error() { active?.onerror?.({ error: 'network' }); },
    finish() {
      const previous = speaking;
      speaking = null;
      previous?.onend?.();
    },
    end() {
      const previous = active;
      active = null;
      previous?.onend?.();
    },
  };
  class Recognizer {
    static async available(options) {
      return options.processLocally && local ? 'available' : 'unavailable';
    }
    constructor() {
      if (!noLocalControl) this.processLocally = false;
    }
    start() {
      if (active) throw new Error('Two simultaneous listeners');
      samples.starts.push({ local: this.processLocally, lang: this.lang });
      active = this;
      if (denied) return queueMicrotask(() => {
        this.onerror?.({ error: 'not-allowed' });
        this.abort();
      });
      queueMicrotask(() => this.onstart?.());
    }
    abort() {
      if (active === this) samples.end();
    }
    stop() { this.abort(); }
  }
  const synth = {
    getVoices: () => [
      { localService: false, lang: 'zh-CN', name: '远程' },
      { localService: true, lang: 'zh-CN', name: '本机' },
    ],
    speak(utterance) {
      if (speaking) samples.collisions++;
      speaking = utterance;
      samples.speech.push({ text: utterance.text, voice: utterance.voice?.name });
      utterance.onstart?.();
    },
    cancel() {
      if (speaking) samples.cancellations++;
      samples.finish();
    },
  };
  const replace = (property, value) => Object.defineProperty(window, property, { value, configurable: true });
  replace('SpeechRecognition', undefined);
  replace('webkitSpeechRecognition', support ? Recognizer : undefined);
  replace('speechSynthesis', silent ? undefined : synth);
  replace('SpeechSynthesisUtterance', class { constructor(text) { this.text = text; } });
}
