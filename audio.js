/**
     * ============================================================================
     * SILNIK DŹWIĘKOWY I MUZYCZNY (WEB AUDIO API - ZERO ZEWNĘTRZNYCH PLIKÓW)
     * ============================================================================
     */
    const SoundEngine = (() => {
        let ctx = null;
        let muted = false;
        let musicPlaying = false;
        let musicTimer = null;
        let beatStep = 0;
        let currentTempoMultiplier = 1.0;

        function init() {
            if (!ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx) ctx = new AudioCtx();
            }
            if (ctx && ctx.state === 'suspended') {
                ctx.resume();
            }
        }

        function toggleMute() {
            muted = !muted;
            const icon = document.getElementById('muteIcon');
            const label = document.getElementById('muteLabel');
            if (icon) icon.textContent = muted ? '🔇' : '🔊';
            if (label) label.textContent = muted ? 'WYCISZONO [N]' : 'AUDIO [N]';
            if (muted) stopMusic();
        }

        function playTone(freq, type, duration, gainVal = 0.15, slideFreq = null, delay = 0) {
            if (muted) return;
            init();
            if (!ctx) return;
            try {
                const now = ctx.currentTime + delay;
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = type;
                osc.frequency.setValueAtTime(freq, now);
                if (slideFreq) {
                    osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideFreq), now + duration);
                }
                gain.gain.setValueAtTime(gainVal, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + duration);
            } catch (e) {}
        }

        function playNoise(duration, gainVal = 0.2, filterFreq = 1000, filterType = 'bandpass') {
            if (muted) return;
            init();
            if (!ctx) return;
            try {
                const bufferSize = Math.floor(ctx.sampleRate * duration);
                const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    data[i] = Math.random() * 2 - 1;
                }
                const noise = ctx.createBufferSource();
                noise.buffer = buffer;

                const filter = ctx.createBiquadFilter();
                filter.type = filterType;
                filter.frequency.value = filterFreq;

                const gain = ctx.createGain();
                gain.gain.setValueAtTime(gainVal, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);

                noise.connect(filter);
                filter.connect(gain);
                gain.connect(ctx.destination);
                noise.start();
            } catch (e) {}
        }

        const sfx = {
            uiMove: () => playTone(440, 'sine', 0.06, 0.07, 520),
            uiSelect: () => playTone(620, 'triangle', 0.12, 0.12, 880),
            rouletteTick: (pitch = 1) => playTone(320 * pitch, 'square', 0.05, 0.08, 480 * pitch),
            rouletteWin: () => {
                playTone(523.25, 'triangle', 0.15, 0.15, null, 0);
                playTone(659.25, 'triangle', 0.15, 0.15, null, 0.08);
                playTone(783.99, 'triangle', 0.25, 0.18, null, 0.16);
            },
            countdownBeep: (final = false) => {
                if (final) {
                    playTone(880, 'sawtooth', 0.38, 0.22, 1174);
                } else {
                    playTone(440, 'sine', 0.18, 0.16);
                }
            },
            wallBounce: (intensity = 1) => {
                const g = Math.min(0.22, 0.06 + intensity * 0.12);
                playTone(130 + intensity * 40, 'sine', 0.14, g, 55);
            },
            orbClash: (heavy = false) => {
                playTone(heavy ? 180 : 260, 'sawtooth', 0.18, 0.18, 70);
                playNoise(0.12, 0.15, 1800, 'highpass');
            },
            acid: () => {
                playNoise(0.35, 0.18, 2400, 'bandpass');
                playTone(320, 'sine', 0.3, 0.08, 620);
            },
            gunshot: () => {
                playNoise(0.14, 0.24, 1200, 'lowpass');
                playTone(240, 'sawtooth', 0.1, 0.15, 60);
            },
            cannon: () => {
                playNoise(0.45, 0.32, 380, 'lowpass');
                playTone(110, 'sine', 0.42, 0.28, 32);
            },
            laser: () => {
                playTone(1250, 'sawtooth', 0.28, 0.18, 180);
                playTone(1650, 'sine', 0.25, 0.12, 240);
            },
            sword: () => {
                playNoise(0.16, 0.16, 3200, 'highpass');
                playTone(740, 'triangle', 0.14, 0.12, 420);
            },
            ice: () => {
                playTone(1400, 'sine', 0.22, 0.14, 2100);
                playNoise(0.2, 0.14, 4200, 'highpass');
            },
            lightning: () => {
                playNoise(0.28, 0.25, 2800, 'bandpass');
                playTone(900, 'square', 0.2, 0.15, 140);
            },
            magic: () => {
                playTone(420, 'sine', 0.3, 0.14, 840);
                playTone(630, 'triangle', 0.3, 0.1, 315);
            },
            victory: () => {
                const notes = [523.25, 659.25, 783.99, 1046.5];
                notes.forEach((n, i) => playTone(n, 'triangle', 0.32, 0.18, null, i * 0.12));
            }
        };

        function startMusic() {
            if (muted || musicPlaying) return;
            init();
            musicPlaying = true;
            beatStep = 0;

            const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
            function tick() {
                if (!musicPlaying || muted) return;
                const note = bassNotes[beatStep % bassNotes.length];
                playTone(note, 'sawtooth', 0.13, 0.055, note * 0.95);
                if (beatStep % 2 === 0) {
                    playTone(65, 'sine', 0.12, 0.09, 32);
                } else {
                    playNoise(0.06, 0.04, 3000, 'highpass');
                }
                beatStep++;
                const baseInterval = 220;
                const interval = Math.max(135, baseInterval / currentTempoMultiplier);
                musicTimer = setTimeout(tick, interval);
            }
            tick();
        }

        function setMusicIntensity(maxHatred) {
            currentTempoMultiplier = maxHatred > 0.7 ? 1.32 : (1.0 + maxHatred * 0.25);
        }

        function stopMusic() {
            musicPlaying = false;
            if (musicTimer) {
                clearTimeout(musicTimer);
                musicTimer = null;
            }
        }

        return { init, toggleMute, sfx, startMusic, stopMusic, setMusicIntensity };
    })();
