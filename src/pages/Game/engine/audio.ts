class RetroAudio {
	private ctx: AudioContext | null = null;
	private bgmTimer: number | null = null;
	private step = 0;

	private ensureCtx(): AudioContext | null {
		if (typeof window === "undefined") return null;
		const AudioCtx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext })
				.webkitAudioContext;
		if (!AudioCtx) return null;
		if (!this.ctx) this.ctx = new AudioCtx();
		if (this.ctx.state === "suspended") {
			this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	playTone(
		freq: number,
		duration: number,
		type: OscillatorType = "square",
		volume = 0.045,
	) {
		try {
			const ctx = this.ensureCtx();
			if (!ctx) return;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = type;
			osc.frequency.setValueAtTime(freq, ctx.currentTime);
			gain.gain.setValueAtTime(volume, ctx.currentTime);
			gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start();
			osc.stop(ctx.currentTime + duration);
		} catch {
			// ignoruj błędy audio
		}
	}

	startBgm() {
		if (this.bgmTimer !== null) return;
		const notes = [262, 330, 392, 523, 392, 330, 294, 392];
		this.bgmTimer = window.setInterval(() => {
			const freq = notes[this.step % notes.length];
			this.step++;
			this.playTone(freq, 0.11, "triangle", 0.014);
		}, 240);
	}

	stopBgm() {
		if (this.bgmTimer !== null) {
			clearInterval(this.bgmTimer);
			this.bgmTimer = null;
		}
	}
}

export const retroAudio = new RetroAudio();
