    /**
     * ============================================================================
     * GŁÓWNY MODUŁ GRY (GAME STATE MACHINE, FIZYKA, SPLIT-SCREEN, RENDER)
     * ============================================================================
     */
    const Game = (() => {
        const canvas = document.getElementById('gameCanvas');
        const ctx = canvas.getContext('2d');

        // Parametry fizyczne areny (zgodnie ze specyfikacją R = 650 px)
        const ARENA_RADIUS = 650;
        const ORB_RADIUS = 32;
        const MIN_SPEED = 240;
        const MAX_SPEED = 980;
        const SPLIT_ORB_MAX_COUNT = 16;

        let width = window.innerWidth;
        let height = window.innerHeight;

        function resizeCanvas() {
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = width;
            canvas.height = height;
        }
        window.addEventListener('resize', resizeCanvas);
        resizeCanvas();

        // Stany gry: MAIN_MENU | LOBBY_SETUP | COUNTDOWN_AND_AIM | COMBAT | GAME_OVER
        let state = 'MAIN_MENU';
        let lastTime = performance.now();
        let hitstopTimer = 0;
        let slowMoTimer = 0;
        let countdownTimer = 5.0;
        let lastCountdownInt = 6;

        // Stan klawiszy
        const keys = {};

        // Dane graczy w Lobby
        const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_<✔'.split('');
        const lobbyPlayers = [
            {
                name: 'Gracz 1',
                orbIndex: 0,
                ready: false,
                rolling: false,
                focusRow: 1, // 0: Imię, 1: Przycisk Losuj, 2: Przycisk Gotowy
                kbOpen: false,
                kbIndex: 0
            },
            {
                name: 'Gracz 2',
                orbIndex: 3,
                ready: false,
                rolling: false,
                focusRow: 1,
                kbOpen: false,
                kbIndex: 0
            }
        ];

        // Kamery Split-Screen i dynamiczne scalanie
        const cameras = [
            { x: -350, y: 0, shake: 0 },
            { x: 350, y: 0, shake: 0 }
        ];
        let isScreenMerged = false;
        let splitBlend = 1.0; // 1.0 = pełny podział 50/50, 0.0 = jeden wspólny ekran
        let sharedZoom = 1.0;
        let forceFullArenaView = false;

        function updateFullViewButton() {
            const btn = document.getElementById('btnFullView');
            const lbl = document.getElementById('fullViewLabel');
            if (!btn || !lbl) return;
            if (forceFullArenaView) {
                btn.classList.add('border-amber-400', 'bg-amber-950/80', 'text-amber-200');
                lbl.textContent = 'WIDOK CAŁEJ ARENY [V]';
            } else {
                btn.classList.remove('border-amber-400', 'bg-amber-950/80', 'text-amber-200');
                lbl.textContent = 'CAŁA ARENA [V]';
            }
        }

        function toggleFullArenaView() {
            SoundEngine.init();
            SoundEngine.sfx.uiSelect();
            forceFullArenaView = !forceFullArenaView;
            updateFullViewButton();
        }

        // Obiekty rozgrywki
        let orbs = [];
        let projectiles = [];
        let hazards = [];
        let pillars = [];
        let blackHoles = [];
        let minions = [];
        let splitCells = [];
        let sandboxMode = false;
        let recentTypedKeys = '';
        let particles = [];
        let floatingTexts = [];
        let laserBeams = [];
        let lightningBolts = [];

        // Tworzenie obiektu kuli gracza
        function createOrbEntity(playerIdx) {
            const lp = lobbyPlayers[playerIdx];
            const data = ORB_CLASSES[lp.orbIndex];
            const startX = playerIdx === 0 ? -430 : 430;
            const startAim = playerIdx === 0 ? 0 : Math.PI;

            return {
                idx: playerIdx,
                name: lp.name || `Gracz ${playerIdx + 1}`,
                data,
                mass: data.mass,
                baseMass: data.mass,
                x: startX,
                y: 0,
                vx: 0,
                vy: 0,
                radius: ORB_RADIUS * (data.visualScale || 1),
                baseRadius: ORB_RADIUS * (data.visualScale || 1),
                hp: data.hp,
                maxHp: data.hp,
                hatred: 0,
                aimAngle: startAim,
                swordAngle: 0,
                cooldownTimer: 1.0,
                passiveTimer: 1.2,
                medicKnifeCooldown: 0,
                splitCount: 1,
                poisonTimer: 0,
                poisonTick: 0,
                burnTimer: 0,
                burnTick: 0,
                slowTimer: 0,
                frozenTimer: 0,
                whirlwindTimer: 0,
                spearExtendTimer: 0,
                holyChargeTimer: 0,
                laserChargeTimer: 0,
                laserTargetAngle: startAim,
                scaleX: 1,
                scaleY: 1,
                trail: [],
                damageDealt: 0
            };
        }

        // ========================================================================
        // NAWIGACJA EKRANÓW I LOBBY
        // ========================================================================
        function hideAllScreens() {
            document.getElementById('screenMainMenu').classList.add('hidden');
            document.getElementById('screenLobby').classList.add('hidden');
            document.getElementById('screenLobby').classList.remove('flex');
            document.getElementById('screenGameOver').classList.add('hidden');
            document.getElementById('screenGameOver').classList.remove('flex');
        }

        function closeModals() {
            document.getElementById('modalCatalog').classList.add('hidden');
            document.getElementById('modalCatalog').classList.remove('flex');
            document.getElementById('modalRules').classList.add('hidden');
            document.getElementById('modalRules').classList.remove('flex');
        }

        function openCatalog() {
            SoundEngine.init();
            SoundEngine.sfx.uiSelect();
            const grid = document.getElementById('catalogGrid');
            grid.innerHTML = '';

            ORB_CLASSES.forEach((orb, idx) => {
                const card = document.createElement('div');
                card.className = 'bg-zinc-900/90 border border-zinc-800 hover:border-zinc-600 rounded-2xl p-4 flex flex-col gap-3 transition';
                card.innerHTML = `
                    <div class="flex items-center gap-3">
                        <canvas id="catCanvas_${idx}" width="74" height="74" class="w-16 h-16 rounded-xl bg-zinc-950 border border-zinc-800 shrink-0"></canvas>
                        <div>
                            <span class="text-[11px] font-bold uppercase tracking-wider text-zinc-400">${orb.category}</span>
                            <h3 class="font-display font-bold text-lg text-white leading-tight">${idx + 1}. ${orb.name}</h3>
                            <div class="flex gap-2 text-xs text-zinc-400 mt-0.5">
                                <span>❤️ ${orb.hp}</span>
                                <span>⚡ ${orb.baseSpeed}</span>
                                <span>⏱️ ${orb.cooldown}s</span>
                            </div>
                        </div>
                    </div>
                    <div class="text-xs text-zinc-300 bg-zinc-950/70 p-2.5 rounded-xl border border-zinc-800/80">
                        <span class="text-amber-400 font-bold">Pasyw:</span> ${orb.passiveDesc}
                    </div>
                    <div class="text-xs text-zinc-200 bg-red-950/25 p-2.5 rounded-xl border border-red-900/40">
                        <span class="text-red-400 font-bold">Moc [Z/M] — ${orb.abilityName}:</span> ${orb.abilityDesc}
                    </div>
                `;
                grid.appendChild(card);

                setTimeout(() => {
                    const c = document.getElementById(`catCanvas_${idx}`);
                    if (c) {
                        const cctx = c.getContext('2d');
                        drawOrbVisual(cctx, 37, 37, 21 * (orb.visualScale || 1), orb, { aimAngle: -0.35, swordAngle: 0.7, playerIndex: idx % 2 });
                    }
                }, 0);
            });

            const modal = document.getElementById('modalCatalog');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        function openRules() {
            SoundEngine.init();
            SoundEngine.sfx.uiSelect();
            const modal = document.getElementById('modalRules');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        function backToMenu() {
            SoundEngine.stopMusic();
            SoundEngine.sfx.uiSelect();
            closeModals();
            hideAllScreens();
            state = 'MAIN_MENU';
            document.getElementById('screenMainMenu').classList.remove('hidden');
        }

        function goToLobby() {
            if (document.activeElement) document.activeElement.blur();
            SoundEngine.init();
            SoundEngine.sfx.uiSelect();
            closeModals();
            hideAllScreens();
            sandboxMode = false;
            document.getElementById('lobbyTitle').textContent = 'WYBÓR POSTACI I GOTOWOŚĆ';
            document.getElementById('lobbySubtitle').textContent = 'Wpisz nick, wylosuj kulę i zatwierdź gotowy po obu stronach';
            state = 'LOBBY_SETUP';

            lobbyPlayers.forEach((p, idx) => {
                p.ready = false;
                p.rolling = false;
                p.kbOpen = false;
                p.focusRow = 1;
                p.orbIndex = Math.floor(Math.random() * ORB_CLASSES.length);
            });

            const lobby = document.getElementById('screenLobby');
            lobby.classList.remove('hidden');
            lobby.classList.add('flex');
            renderLobby();
        }

        function openSandbox() {
            goToLobby();
            sandboxMode = true;
            lobbyPlayers.forEach(player => {
                player.ready = false;
                player.orbIndex = 0;
            });
            document.getElementById('lobbyTitle').textContent = 'SANDBOX — WYBÓR KUL';
            document.getElementById('lobbySubtitle').textContent = 'Obejrzyj klasy i wybierz własną kulę, a potem zatwierdź gotowość.';
            renderLobby();
        }

        function rollOrbForPlayer(pIdx) {
            const p = lobbyPlayers[pIdx];
            if (p.rolling || p.ready) return;
            SoundEngine.init();
            p.focusRow = 1;
            p.rolling = true;
            renderLobby();

            let steps = 16 + Math.floor(Math.random() * 8);
            let step = 0;

            function nextTick() {
                p.orbIndex = (p.orbIndex + 1 + Math.floor(Math.random() * 3)) % ORB_CLASSES.length;
                SoundEngine.sfx.rouletteTick(0.85 + (step / steps) * 0.5);
                renderLobby();
                step++;
                if (step < steps) {
                    setTimeout(nextTick, 45 + step * 7);
                } else {
                    p.rolling = false;
                    SoundEngine.sfx.rouletteWin();
                    renderLobby();
                }
            }
            nextTick();
        }

        function toggleReady(pIdx) {
            const p = lobbyPlayers[pIdx];
            if (p.rolling) return;
            SoundEngine.init();
            p.focusRow = 2;
            p.ready = !p.ready;
            p.kbOpen = false;
            SoundEngine.sfx.uiSelect();
            renderLobby();

            if (lobbyPlayers[0].ready && lobbyPlayers[1].ready) {
                setTimeout(() => {
                    if (state === 'LOBBY_SETUP' && lobbyPlayers[0].ready && lobbyPlayers[1].ready) {
                        startCountdown();
                    }
                }, 650);
            }
        }

        function renderLobby() {
            const forceBtn = document.getElementById('btnForceStart');
            if (lobbyPlayers[0].ready && lobbyPlayers[1].ready) {
                forceBtn.classList.remove('hidden');
            } else {
                forceBtn.classList.add('hidden');
            }

            lobbyPlayers.forEach((p, pIdx) => {
                const panel = document.getElementById(`lobbyPanel${pIdx}`);
                const orb = ORB_CLASSES[p.orbIndex];
                const isP1 = pIdx === 0;
                const keysHint = isP1 ? 'WASD + Z' : 'IJKL + M';

                const baseGradient = isP1
                    ? 'from-blue-950/35 via-zinc-900/95 to-zinc-950'
                    : 'from-rose-950/35 via-zinc-900/95 to-zinc-950';
                const borderStyle = p.ready
                    ? 'border-emerald-500 ring-4 ring-emerald-400/50 shadow-[0_0_35px_rgba(16,185,129,0.28)]'
                    : (isP1 ? 'border-blue-500/30' : 'border-rose-500/30');

                panel.className = `p-4 sm:p-6 flex flex-col justify-between bg-gradient-to-b ${baseGradient} border-4 ${borderStyle} rounded-2xl transition-all overflow-y-auto`;

                if (p.kbOpen) {
                    const kbGrid = ALPHABET.map((ch, idx) => {
                        const selected = idx === p.kbIndex;
                        const label = ch === '_' ? 'SPACJA' : (ch === '<' ? '⌫' : ch);
                        return `<button type="button" onclick="LobbyActions.pressKey(${pIdx}, ${idx})"
                            class="p-2.5 rounded-xl font-display font-bold text-xs sm:text-sm transition cursor-pointer ${
                                selected
                                    ? 'bg-amber-400 text-zinc-950 scale-105 shadow-md'
                                    : (ch === '✔' ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700')
                            }">${label}</button>`;
                    }).join('');

                    panel.innerHTML = `
                        <div class="space-y-4">
                            <div class="flex items-center justify-between border-b border-zinc-800 pb-3">
                                <span class="font-display font-black text-base sm:text-lg ${isP1 ? 'text-blue-400' : 'text-rose-400'}">
                                    ${isP1 ? '🔵 GRACZ 1' : '🔴 GRACZ 2'} — WPISZ SWOJE IMIĘ
                                </span>
                                <span class="text-xs font-bold text-zinc-400 bg-zinc-900 px-2.5 py-1 rounded-lg border border-zinc-800">${keysHint}</span>
                            </div>
                            <div class="p-4 rounded-2xl bg-zinc-950 border-2 border-amber-400 font-display text-2xl sm:text-3xl font-black text-center text-white tracking-wider">
                                ${p.name || '_'}
                            </div>
                            <div class="grid grid-cols-7 sm:grid-cols-8 gap-1.5">
                                ${kbGrid}
                            </div>
                        </div>
                        <button type="button" onclick="LobbyActions.closeKb(${pIdx})" class="mt-4 w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 font-display font-black text-base text-white shadow-lg cursor-pointer">
                            ✔ ZATWIERDŹ IMIĘ [${isP1 ? 'Z' : 'M'}]
                        </button>
                    `;
                    return;
                }

                // Paski statystyk do podglądu w Lobby
                const hpPct = Math.min(100, Math.round((orb.hp / 1350) * 100));
                const spdPct = Math.min(100, Math.round((orb.baseSpeed / 500) * 100));
                const cdPct = Math.min(100, Math.round(((9.5 - orb.cooldown) / 6.0) * 100));

                const rollFocused = p.focusRow === 1;
                const rollLabel = p.rolling
                    ? '🎰 LOSOWANIE KULI...'
                    : `${rollFocused && !p.ready ? '▶ ' : ''}🎲 LOSUJ INNĄ KULĘ [${isP1 ? 'Z' : 'M'}]${rollFocused && !p.ready ? ' ◀' : ''}`;

                let rollBtnClass = '';
                if (p.rolling) {
                    rollBtnClass = 'bg-amber-600 text-white animate-pulse border-2 border-white';
                } else if (p.ready) {
                    rollBtnClass = rollFocused
                        ? 'bg-zinc-800 text-zinc-500 border-2 border-amber-400 cursor-not-allowed'
                        : 'bg-zinc-800 text-zinc-500 border border-zinc-700 cursor-not-allowed';
                } else if (rollFocused) {
                    rollBtnClass = 'bg-gradient-to-r from-amber-400 to-orange-500 text-zinc-950 border-2 border-white shadow-[0_0_16px_rgba(251,191,36,0.55)]';
                } else {
                    rollBtnClass = 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-zinc-950 border border-amber-300/30 shadow-lg shadow-orange-600/20';
                }

                panel.innerHTML = `
                    <div class="space-y-3.5">
                        <!-- Nagłówek gracza -->
                        <div class="flex items-center justify-between pb-2 border-b border-zinc-800/80">
                            <div class="flex items-center gap-2.5">
                                <span class="w-3.5 h-3.5 rounded-full ${isP1 ? 'bg-blue-500 shadow-[0_0_12px_#3b82f6]' : 'bg-rose-500 shadow-[0_0_12px_#f43f5e]'}"></span>
                                <span class="font-display font-black text-lg sm:text-2xl ${isP1 ? 'text-blue-400' : 'text-rose-400'}">
                                    ${isP1 ? 'GRACZ 1' : 'GRACZ 2'}
                                </span>
                            </div>
                            <span class="text-xs font-bold text-zinc-300 bg-zinc-950/90 px-3 py-1 rounded-lg border border-zinc-800">
                                Sterowanie: <strong class="text-amber-400">${keysHint}</strong>
                            </span>
                        </div>

                        <!-- 1. Pole Imienia (focusRow === 0) -->
                        <button type="button" id="lobbyFocus_${pIdx}_0" onclick="LobbyActions.openKb(${pIdx})"
                            class="w-full px-4 py-3 rounded-2xl text-left flex items-center justify-between transition cursor-pointer ${
                                p.focusRow === 0
                                    ? 'bg-zinc-800/95 border-2 border-amber-400 shadow-md'
                                    : 'bg-zinc-950/80 border border-zinc-800 hover:border-zinc-700'
                            }">
                            <div class="flex items-center gap-3">
                                <span class="text-lg">🏷️</span>
                                <div>
                                    <div class="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">Imię na arenie</div>
                                    <div class="font-display font-black text-lg sm:text-xl text-white">${p.name}</div>
                                </div>
                            </div>
                            <span class="text-xs bg-zinc-900 border border-zinc-700 px-3 py-1.5 rounded-xl text-amber-300 font-bold">✏️ Edytuj</span>
                        </button>

                        <!-- 2. Prezentacja Wylosowanej Kuli -->
                        <div class="p-4 rounded-2xl border bg-zinc-950/75 border-zinc-800 space-y-3.5">
                            <div class="flex flex-col sm:flex-row items-center gap-4">
                                <!-- Podest z podglądem kuli -->
                                <div class="relative shrink-0">
                                    <canvas id="lobbyOrbCanvas_${pIdx}" width="116" height="116" class="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-zinc-950 border border-zinc-800 shadow-inner"></canvas>
                                    <span class="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-[10px] font-bold text-zinc-300 whitespace-nowrap">
                                        #${p.orbIndex + 1} / ${ORB_CLASSES.length}
                                    </span>
                                </div>

                                <!-- Nazwa i paski statystyk -->
                                <div class="min-w-0 flex-1 w-full space-y-2">
                                    <div>
                                        <span class="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">${orb.category}</span>
                                        <h3 class="font-display font-black text-xl sm:text-2xl text-white truncate mt-0.5">${orb.name}</h3>
                                    </div>

                                    <div class="space-y-1.5 text-xs">
                                        <div>
                                            <div class="flex justify-between text-zinc-400 mb-0.5"><span>❤️ Zdrowie (HP)</span><strong class="text-white">${orb.hp}</strong></div>
                                            <div class="h-1.5 rounded-full bg-zinc-800 overflow-hidden"><div class="h-full bg-emerald-500 rounded-full" style="width:${hpPct}%"></div></div>
                                        </div>
                                        <div>
                                            <div class="flex justify-between text-zinc-400 mb-0.5"><span>⚡ Prędkość bazowa</span><strong class="text-white">${orb.baseSpeed}</strong></div>
                                            <div class="h-1.5 rounded-full bg-zinc-800 overflow-hidden"><div class="h-full bg-amber-400 rounded-full" style="width:${spdPct}%"></div></div>
                                        </div>
                                        <div>
                                            <div class="flex justify-between text-zinc-400 mb-0.5"><span>⏱️ Odnowienie mocy</span><strong class="text-white">${orb.cooldown}s</strong></div>
                                            <div class="h-1.5 rounded-full bg-zinc-800 overflow-hidden"><div class="h-full bg-sky-400 rounded-full" style="width:${cdPct}%"></div></div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <!-- Opisy Pasywu i Mocy -->
                            <div class="grid grid-cols-1 gap-2 text-xs">
                                <div class="bg-zinc-950/90 p-2.5 rounded-xl border border-zinc-800/90 text-zinc-300">
                                    <span class="text-amber-400 font-bold uppercase tracking-wider">Pasyw:</span> ${orb.passiveDesc}
                                </div>
                                <div class="bg-red-950/25 p-2.5 rounded-xl border border-red-900/40 text-zinc-200">
                                    <span class="text-red-400 font-bold uppercase tracking-wider">Moc [${isP1 ? 'Z' : 'M'}] — ${orb.abilityName}:</span> ${orb.abilityDesc}
                                </div>
                            </div>
                        </div>
                    </div>

                    <div>
                        <!-- 2.5. Przycisk Losuj (focusRow === 1) -->
                        ${sandboxMode
                            ? `<label class="block text-xs font-bold text-violet-200 mb-2">WYBIERZ KULĘ — ${ORB_CLASSES.length} DOSTĘPNYCH
                                <select onchange="LobbyActions.selectOrb(${pIdx}, this.value)" ${p.ready ? 'disabled' : ''} class="mt-1 w-full p-3 rounded-xl bg-zinc-950 border border-violet-500/60 text-white">
                                    ${ORB_CLASSES.map((item, index) => `<option value="${index}" ${index === p.orbIndex ? 'selected' : ''}>${index + 1}. ${item.name} — ${item.hp} HP</option>`).join('')}
                                </select>
                               </label>`
                            : `<button type="button" id="lobbyFocus_${pIdx}_1" onclick="LobbyActions.roll(${pIdx})" ${p.ready || p.rolling ? 'disabled' : ''}
                                class="w-full py-3 rounded-xl font-display font-black text-sm sm:text-base tracking-wider transition cursor-pointer ${rollBtnClass}">
                                ${rollLabel}
                               </button>`}

                        <!-- 3. Przycisk GOTOWY (focusRow === 2) -->
                        <button type="button" id="lobbyFocus_${pIdx}_2" onclick="LobbyActions.ready(${pIdx})"
                            class="mt-4 w-full py-3.5 sm:py-4 rounded-2xl font-display font-black text-lg sm:text-xl tracking-wider transition cursor-pointer ${
                                p.ready
                                    ? `bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-lg shadow-emerald-500/40 ${p.focusRow === 2 ? 'border-2 border-white' : 'ring-2 ring-emerald-300'}`
                                    : (p.focusRow === 2
                                        ? 'bg-zinc-800 border-2 border-amber-400 text-white'
                                        : 'bg-zinc-800/90 hover:bg-zinc-700 border border-zinc-700 text-zinc-200')
                            }">
                            ${p.ready ? '✔ GOTOWY DO WALKI! (KLIKNIJ ABY ANULOWAĆ)' : `${p.focusRow === 2 ? '▶ ' : ''}⚔️ POTWIERDŹ GOTOWOŚĆ${p.focusRow === 2 ? ' ◀' : ''}`}
                        </button>
                    </div>
                `;

                setTimeout(() => {
                    const c = document.getElementById(`lobbyOrbCanvas_${pIdx}`);
                    if (c) {
                        const cctx = c.getContext('2d');
                        drawOrbVisual(cctx, 58, 58, 32 * (orb.visualScale || 1), orb, { aimAngle: isP1 ? 0 : Math.PI, swordAngle: 0.6, playerIndex: pIdx });
                    }
                }, 0);
            });
        }

        const LobbyActions = {
            openKb: (pIdx) => {
                if (document.activeElement) document.activeElement.blur();
                if (lobbyPlayers[pIdx].ready) return;
                lobbyPlayers[pIdx].focusRow = 0;
                lobbyPlayers[pIdx].kbOpen = true;
                lobbyPlayers[pIdx].kbIndex = 0;
                SoundEngine.sfx.uiSelect();
                renderLobby();
            },
            closeKb: (pIdx) => {
                if (document.activeElement) document.activeElement.blur();
                lobbyPlayers[pIdx].kbOpen = false;
                if (!lobbyPlayers[pIdx].name.trim()) {
                    lobbyPlayers[pIdx].name = `Gracz ${pIdx + 1}`;
                }
                SoundEngine.sfx.uiSelect();
                renderLobby();
            },
            pressKey: (pIdx, keyIdx) => {
                if (document.activeElement) document.activeElement.blur();
                const p = lobbyPlayers[pIdx];
                const ch = ALPHABET[keyIdx];
                SoundEngine.sfx.uiMove();
                if (ch === '✔') {
                    LobbyActions.closeKb(pIdx);
                    return;
                } else if (ch === '<') {
                    p.name = p.name.slice(0, -1);
                } else if (ch === '_') {
                    if (p.name.length < 14) p.name += ' ';
                } else {
                    if (p.name === `Gracz ${pIdx + 1}`) p.name = '';
                    if (p.name.length < 14) p.name += ch;
                }
                renderLobby();
            },
            roll: (pIdx) => {
                if (document.activeElement) document.activeElement.blur();
                rollOrbForPlayer(pIdx);
            },
            selectOrb: (pIdx, value) => {
                const player = lobbyPlayers[pIdx];
                if (!sandboxMode || player.ready) return;
                player.orbIndex = Math.max(0, Math.min(ORB_CLASSES.length - 1, Number(value) || 0));
                SoundEngine.sfx.uiMove();
                renderLobby();
            },
            ready: (pIdx) => {
                if (document.activeElement) document.activeElement.blur();
                toggleReady(pIdx);
            }
        };

        // ========================================================================
        // START ODLICZANIA (COUNTDOWN_AND_AIM) I WALKI (COMBAT)
        // ========================================================================
        function startCountdown() {
            if (document.activeElement) document.activeElement.blur();
            SoundEngine.init();
            hideAllScreens();
            closeModals();

            state = 'COUNTDOWN_AND_AIM';
            countdownTimer = 5.0;
            lastCountdownInt = 6;
            hitstopTimer = 0;
            slowMoTimer = 0;

            orbs = [createOrbEntity(0), createOrbEntity(1)];
            projectiles = [];
            hazards = [];
            pillars = [];
            blackHoles = [];
            minions = [];
            splitCells = [];
            particles = [];
            floatingTexts = [];
            laserBeams = [];
            lightningBolts = [];

            cameras[0] = { x: orbs[0].x, y: orbs[0].y, shake: 0 };
            cameras[1] = { x: orbs[1].x, y: orbs[1].y, shake: 0 };
            isScreenMerged = false;
            splitBlend = 1.0;
            sharedZoom = 1.0;
            forceFullArenaView = false;
            updateFullViewButton();
        }

        function launchCombat() {
            state = 'COMBAT';
            SoundEngine.sfx.countdownBeep(true);
            SoundEngine.startMusic();

            orbs.forEach((orb) => {
                const speed = orb.data.baseSpeed * 1.2;
                orb.vx = Math.cos(orb.aimAngle) * speed;
                orb.vy = Math.sin(orb.aimAngle) * speed;
                spawnParticles(orb.x, orb.y, orb.data.accent, 18, 260);
            });
        }

        function rematch() {
            goToLobby();
        }

        // ========================================================================
        // SYSTEM EFEKTÓW WIZUALNYCH (PARTICLES, FLOATING TEXT, HITSTOP)
        // ========================================================================
        function spawnParticles(x, y, color, count = 12, speed = 220, life = 0.45) {
            for (let i = 0; i < count; i++) {
                const a = Math.random() * Math.PI * 2;
                const s = (0.25 + Math.random() * 0.75) * speed;
                particles.push({
                    x,
                    y,
                    vx: Math.cos(a) * s,
                    vy: Math.sin(a) * s,
                    color,
                    size: 2.5 + Math.random() * 4,
                    life,
                    maxLife: life
                });
            }
        }

        function addFloatingText(x, y, text, color = '#ffffff', size = 18) {
            floatingTexts.push({
                x: x + (Math.random() - 0.5) * 20,
                y: y - 24,
                vy: -65,
                text,
                color,
                size,
                life: 0.9,
                maxLife: 0.9
            });
        }

        function triggerCameraShake(playerIdx, amount) {
            if (playerIdx === -1) {
                cameras[0].shake = Math.max(cameras[0].shake, amount);
                cameras[1].shake = Math.max(cameras[1].shake, amount);
            } else if (cameras[playerIdx]) {
                cameras[playerIdx].shake = Math.max(cameras[playerIdx].shake, amount);
            }
        }

        // ========================================================================
        // OBRAŻENIA I ESKALACJA „BŁĘDNY KRĄG NIENAWIŚCI”
        // ========================================================================
        function getDamageMultiplier(attacker) {
            return 1 + 1.2 * attacker.hatred;
        }

        function getSpeedMultiplier(orb) {
            const slowFactor = orb.slowTimer > 0 ? 0.2 : 1.0;
            return (1 + 1.4 * orb.hatred) * slowFactor;
        }

        function dealDamage(attacker, target, rawDamage, color = '#f87171', isCrit = false) {
            if (state !== 'COMBAT') return;
            if (splitCells.includes(target)) {
                damageSplitCell(attacker, target, rawDamage, color);
                return;
            }

            const finalDmg = Math.max(1, Math.round(rawDamage * (attacker ? getDamageMultiplier(attacker) : 1)));
            target.hp = Math.max(0, target.hp - finalDmg);
            if (attacker) {
                attacker.damageDealt += finalDmg;
            }

            // Aktualizacja wskaźnika Nienawiści H = 1 - (HP / MaxHP)
            target.hatred = Math.min(1, Math.max(0, 1 - target.hp / target.maxHp));

            const maxH = Math.max(orbs[0].hatred, orbs[1].hatred);
            SoundEngine.setMusicIntensity(maxH);

            addFloatingText(
                target.x,
                target.y,
                isCrit ? `💥 -${finalDmg}!` : `-${finalDmg}`,
                color,
                isCrit ? 24 : 18
            );
            triggerCameraShake(target.idx, isCrit ? 15 : 7);

            if (isCrit || finalDmg >= 90) {
                hitstopTimer = 0.04;
            }

            // Sprawdzenie końca walki
            if (target.hp <= 0) {
                finishMatch(attacker || orbs[1 - target.idx]);
            }
        }

        function damageSplitCell(attacker, cell, rawDamage, color = '#f87171') {
            const damage = Math.max(1, Math.round(rawDamage * (attacker ? getDamageMultiplier(attacker) : 1)));
            cell.hp = Math.max(0, cell.hp - damage);
            cell.hatred = Math.min(1, Math.max(0, 1 - cell.hp / cell.maxHp));
            if (attacker) attacker.damageDealt += damage;
            addFloatingText(cell.x, cell.y, `-${damage}`, color, 16);
            if (cell.hp > 0) return;

            const index = splitCells.indexOf(cell);
            if (index !== -1) splitCells.splice(index, 1);
            const owner = orbs[cell.ownerIdx];
            if (owner) {
                owner.splitCount = 1 + splitCells.filter(split => split.ownerIdx === cell.ownerIdx).length;
                owner.mass = owner.baseMass;
                owner.radius = owner.baseRadius;
                const ownerDamage = owner.maxHp * 0.05;
                owner.hp = Math.max(0, owner.hp - ownerDamage);
                owner.hatred = Math.min(1, Math.max(0, 1 - owner.hp / owner.maxHp));
                addFloatingText(owner.x, owner.y, `-${Math.ceil(ownerDamage)} HP`, '#f87171', 20);
                SoundEngine.setMusicIntensity(Math.max(orbs[0].hatred, orbs[1].hatred));
                if (owner.hp <= 0) finishMatch(attacker || orbs[1 - owner.idx]);
            }
            spawnParticles(cell.x, cell.y, '#f87171', 14, 220);
            addFloatingText(cell.x, cell.y, 'ZABITA', '#f87171', 20);
        }

        function getNearestEnemyTarget(orb) {
            const mainTarget = orbs[1 - orb.idx];
            const enemyCells = splitCells.filter(cell => cell.ownerIdx !== orb.idx);
            let nearest = mainTarget;
            let nearestDistance = Math.hypot(mainTarget.x - orb.x, mainTarget.y - orb.y);
            for (const cell of enemyCells) {
                const distance = Math.hypot(cell.x - orb.x, cell.y - orb.y);
                if (distance < nearestDistance) {
                    nearest = cell;
                    nearestDistance = distance;
                }
            }
            return nearest;
        }

        function getEnemyTargets(ownerIdx) {
            return [orbs[1 - ownerIdx], ...splitCells.filter(cell => cell.ownerIdx !== ownerIdx)];
        }

        function mergeSplitCells(ownerIdx, survivor, absorbed) {
            const totalMass = survivor.mass + absorbed.mass;
            survivor.x = (survivor.x * survivor.mass + absorbed.x * absorbed.mass) / totalMass;
            survivor.y = (survivor.y * survivor.mass + absorbed.y * absorbed.mass) / totalMass;
            survivor.vx = (survivor.vx * survivor.mass + absorbed.vx * absorbed.mass) / totalMass;
            survivor.vy = (survivor.vy * survivor.mass + absorbed.vy * absorbed.mass) / totalMass;
            survivor.mass = totalMass;
            survivor.radius = Math.sqrt(survivor.radius ** 2 + absorbed.radius ** 2);

            const absorbedIndex = splitCells.indexOf(absorbed);
            if (absorbedIndex !== -1) splitCells.splice(absorbedIndex, 1);

            const owner = orbs[ownerIdx];
            owner.splitCount = 1 + splitCells.filter(cell => cell.ownerIdx === ownerIdx).length;
            if (survivor === owner) {
                owner.mass = owner.baseMass;
                owner.radius = owner.baseRadius;
                owner.hp = owner.maxHp;
                owner.hatred = 0;
                SoundEngine.setMusicIntensity(Math.max(orbs[0].hatred, orbs[1].hatred));
                addFloatingText(owner.x, owner.y, 'MEJOZA: HP ODNOWIONE', '#4ade80', 20);
            }
            spawnParticles(survivor.x, survivor.y, owner.data.accent, 12, 180, 0.4);
        }

        function finishMatch(winner) {
            if (state === 'GAME_OVER') return;
            state = 'GAME_OVER';
            slowMoTimer = 0.75;
            SoundEngine.stopMusic();
            SoundEngine.sfx.victory();
            spawnParticles(orbs[1 - winner.idx].x, orbs[1 - winner.idx].y, '#ef4444', 55, 420, 1.1);
            triggerCameraShake(-1, 22);

            setTimeout(() => {
                document.getElementById('winnerNameDisplay').textContent = winner.name;
                document.getElementById('winnerClassDisplay').textContent = `Klasa: ${winner.data.name} (Nienawiść: ${Math.round(winner.hatred * 100)}%)`;
                document.getElementById('statP1Name').textContent = orbs[0].name;
                document.getElementById('statP1Dmg').textContent = orbs[0].damageDealt;
                document.getElementById('statP2Name').textContent = orbs[1].name;
                document.getElementById('statP2Dmg').textContent = orbs[1].damageDealt;

                const goScreen = document.getElementById('screenGameOver');
                goScreen.classList.remove('hidden');
                goScreen.classList.add('flex');
            }, 900);
        }

        // ========================================================================
        // MOCE SPECJALNE WSZYSTKICH 15 KUL (AKTYWACJA Z / M)
        // ========================================================================
        function activateSpecialAbility(orb) {
            if (state !== 'COMBAT') return;
            if (orb.cooldownTimer > 0 || orb.frozenTimer > 0) return;

            const enemy = orbs[1 - orb.idx];
            const dirX = Math.cos(orb.aimAngle);
            const dirY = Math.sin(orb.aimAngle);

            // Czas odnowienia skraca się o połowę przy pełnej Nienawiści: BaseCD * (1 - 0.5 * H)
            orb.cooldownTimer = orb.data.cooldown * (1 - 1.0 * orb.hatred);

            switch (orb.data.id) {
                case 'toxic': {
                    SoundEngine.sfx.acid();
                    const landX = orb.x + dirX * 195;
                    const landY = orb.y + dirY * 195;
                    hazards.push({
                        type: 'slime',
                        ownerIdx: orb.idx,
                        x: landX,
                        y: landY,
                        radius: 105,
                        timer: 30.0
                    });
                    spawnParticles(landX, landY, '#22c55e', 24, 180, 0.6);
                    break;
                }
                case 'gravity': {
                    SoundEngine.sfx.magic();
                    const bhX = orb.x + dirX * 220;
                    const bhY = orb.y + dirY * 220;
                    blackHoles.push({
                        ownerIdx: orb.idx,
                        x: bhX,
                        y: bhY,
                        radius: 320,
                        timer: 2.0,
                        tickTimer: 0.5
                    });
                    spawnParticles(bhX, bhY, '#c084fc', 26, 200, 0.7);
                    break;
                }
                case 'golem': {
                    SoundEngine.sfx.cannon();
                    [-0.55, 0, 0.55].forEach(offset => {
                        const a = orb.aimAngle + offset;
                        pillars.push({
                            ownerIdx: orb.idx,
                            x: orb.x + Math.cos(a) * 145,
                            y: orb.y + Math.sin(a) * 145,
                            radius: 34,
                            timer: 6.0
                        });
                    });
                    triggerCameraShake(orb.idx, 10);
                    break;
                }
                case 'gunslinger': {
                    for (let i = 0; i < 6; i++) {
                        setTimeout(() => {
                            if (state !== 'COMBAT') return;
                            SoundEngine.sfx.gunshot();
                            const spread = (Math.random() - 0.5) * 0.24;
                            const a = orb.aimAngle + spread;
                            projectiles.push({
                                type: 'bullet',
                                ownerIdx: orb.idx,
                                x: orb.x + Math.cos(a) * (orb.radius + 10),
                                y: orb.y + Math.sin(a) * (orb.radius + 10),
                                vx: Math.cos(a) * 860,
                                vy: Math.sin(a) * 860,
                                radius: 6,
                                damage: 34,
                                color: '#fbbf24',
                                bouncesLeft: 1,
                                pierce: false,
                                life: 2.2
                            });
                        }, i * 55);
                    }
                    break;
                }
                case 'cannoneer': {
                    SoundEngine.sfx.cannon();
                    orb.vx -= dirX * 340;
                    orb.vy -= dirY * 340;
                    projectiles.push({
                        type: 'cannonball',
                        ownerIdx: orb.idx,
                        x: orb.x + dirX * (orb.radius + 16),
                        y: orb.y + dirY * (orb.radius + 16),
                        vx: dirX * 560,
                        vy: dirY * 560,
                        radius: 16,
                        damage: 115,
                        color: '#f97316',
                        bouncesLeft: 0,
                        pierce: false,
                        life: 2.6
                    });
                    triggerCameraShake(orb.idx, 12);
                    break;
                }
                case 'crossbow': {
                    SoundEngine.sfx.sword();
                    [-0.22, 0, 0.22].forEach(spread => {
                        const a = orb.aimAngle + spread;
                        projectiles.push({
                            type: 'bolt',
                            ownerIdx: orb.idx,
                            x: orb.x + Math.cos(a) * (orb.radius + 12),
                            y: orb.y + Math.sin(a) * (orb.radius + 12),
                            vx: Math.cos(a) * 920,
                            vy: Math.sin(a) * 920,
                            radius: 7,
                            damage: 56,
                            knockback: 420,
                            color: '#a3e635',
                            bouncesLeft: 0,
                            pierce: true,
                            life: 2.0
                        });
                    });
                    break;
                }
                case 'laser': {
                    SoundEngine.sfx.magic();
                    orb.laserChargeTimer = 0.4;
                    orb.laserTargetAngle = orb.aimAngle;
                    break;
                }
                case 'paladin': {
                    SoundEngine.sfx.sword();
                    orb.holyChargeTimer = 0.65;
                    orb.vx = dirX * 860;
                    orb.vy = dirY * 860;
                    spawnParticles(orb.x, orb.y, '#fef08a', 20, 240);
                    break;
                }
                case 'berserker': {
                    SoundEngine.sfx.sword();
                    orb.whirlwindTimer = 2.5;
                    spawnParticles(orb.x, orb.y, '#ef4444', 22, 260);
                    break;
                }
                case 'spearman': {
                    SoundEngine.sfx.sword();
                    orb.spearExtendTimer = 0.5;
                    orb.vx += dirX * 260;
                    orb.vy += dirY * 260;
                    break;
                }
                case 'assassin': {
                    SoundEngine.sfx.magic();
                    spawnParticles(orb.x, orb.y, '#a855f7', 22, 220);
                    const enemyDir = Math.atan2(enemy.vy, enemy.vx);
                    const behindAngle = (Math.hypot(enemy.vx, enemy.vy) > 20 ? enemyDir : enemy.aimAngle) + Math.PI;
                    let targetX = enemy.x + Math.cos(behindAngle) * (enemy.radius + orb.radius + 16);
                    let targetY = enemy.y + Math.sin(behindAngle) * (enemy.radius + orb.radius + 16);

                    const dist = Math.hypot(targetX, targetY);
                    if (dist > ARENA_RADIUS - orb.radius - 10) {
                        const scale = (ARENA_RADIUS - orb.radius - 10) / dist;
                        targetX *= scale;
                        targetY *= scale;
                    }
                    orb.x = targetX;
                    orb.y = targetY;
                    orb.aimAngle = Math.atan2(enemy.y - orb.y, enemy.x - orb.x);
                    orb.vx = Math.cos(orb.aimAngle) * 540;
                    orb.vy = Math.sin(orb.aimAngle) * 540;
                    spawnParticles(orb.x, orb.y, '#e879f9', 24, 240);
                    dealDamage(orb, enemy, 95, '#e879f9', true);
                    break;
                }
                case 'pyromancer': {
                    SoundEngine.sfx.cannon();
                    projectiles.push({
                        type: 'fireball',
                        ownerIdx: orb.idx,
                        x: orb.x + dirX * (orb.radius + 14),
                        y: orb.y + dirY * (orb.radius + 14),
                        vx: dirX * 640,
                        vy: dirY * 640,
                        radius: 14,
                        damage: 85,
                        color: '#fb923c',
                        bouncesLeft: 0,
                        pierce: false,
                        life: 2.4
                    });
                    break;
                }
                case 'cryomancer': {
                    SoundEngine.sfx.ice();
                    const novaRadius = 215;
                    spawnParticles(orb.x, orb.y, '#67e8f9', 32, 340, 0.55);
                    if (Math.hypot(enemy.x - orb.x, enemy.y - orb.y) <= novaRadius + enemy.radius) {
                        enemy.frozenTimer = 1.2;
                        dealDamage(orb, enemy, 65, '#67e8f9', false);
                        addFloatingText(enemy.x, enemy.y - 20, '❄️ ZAMROŻONY!', '#a5f3fc', 18);
                    }
                    break;
                }
                case 'electromancer': {
                    const dist = Math.hypot(enemy.x - orb.x, enemy.y - orb.y);
                    if (dist <= 520) {
                        SoundEngine.sfx.lightning();
                        lightningBolts.push({
                            x1: orb.x,
                            y1: orb.y,
                            x2: enemy.x,
                            y2: enemy.y,
                            timer: 0.28
                        });
                        const pushA = Math.atan2(enemy.y - orb.y, enemy.x - orb.x);
                        enemy.vx += Math.cos(pushA) * 520;
                        enemy.vy += Math.sin(pushA) * 520;
                        dealDamage(orb, enemy, 105, '#fde047', true);
                    } else {
                        SoundEngine.sfx.uiMove();
                        orb.cooldownTimer = 1.2;
                        addFloatingText(orb.x, orb.y, 'Za daleko!', '#fde047', 15);
                    }
                    break;
                }
                case 'necromancer': {
                    SoundEngine.sfx.magic();
                    for (let i = 0; i < 3; i++) {
                        const a = orb.aimAngle + (i - 1) * 0.65;
                        minions.push({
                            ownerIdx: orb.idx,
                            x: orb.x + Math.cos(a) * (orb.radius + 18),
                            y: orb.y + Math.sin(a) * (orb.radius + 18),
                            vx: Math.cos(a) * 260,
                            vy: Math.sin(a) * 260,
                            radius: 12,
                            timer: 6.0
                        });
                    }
                    break;
                }
                case 'splitter': {
                    const existingCells = splitCells.filter(cell => cell.ownerIdx === orb.idx);
                    const currentCount = existingCells.length + 1;
                    orb.splitCount = currentCount;
                    if (currentCount >= SPLIT_ORB_MAX_COUNT) {
                        addFloatingText(orb.x, orb.y, 'LIMIT 16!', orb.data.accent, 18);
                        break;
                    }

                    if (Math.random() < 0.2) {
                        SoundEngine.sfx.uiMove();
                        addFloatingText(orb.x, orb.y, 'PODZIAŁ NIEUDANY!', '#f87171', 18);
                        spawnParticles(orb.x, orb.y, '#f87171', 8, 120, 0.35);
                        break;
                    }

                    SoundEngine.sfx.magic();
                    const availableSplits = SPLIT_ORB_MAX_COUNT - currentCount;
                    const parentCandidates = [orb, ...existingCells];
                    for (let i = parentCandidates.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [parentCandidates[i], parentCandidates[j]] = [parentCandidates[j], parentCandidates[i]];
                    }
                    const parents = parentCandidates.slice(0, availableSplits);
                    const newCells = [];

                    parents.forEach(parent => {
                        const daughterRadius = parent.radius * Math.SQRT1_2;
                        const daughterMass = parent.mass * 0.5;
                        parent.radius = daughterRadius;
                        parent.mass = daughterMass;
                        const angle = Math.random() * Math.PI * 2;
                        const splitX = Math.cos(angle);
                        const splitY = Math.sin(angle);
                        parent.vx -= splitX * 90;
                        parent.vy -= splitY * 90;
                        newCells.push({
                            ownerIdx: orb.idx,
                            idx: orb.idx,
                            data: orb.data,
                            hatred: orb.hatred,
                            hp: 50,
                            maxHp: 50,
                            poisonTimer: parent.poisonTimer || 0,
                            poisonTick: parent.poisonTick || 0,
                            burnTimer: parent.burnTimer || 0,
                            burnTick: parent.burnTick || 0,
                            slowTimer: parent.slowTimer || 0,
                            frozenTimer: parent.frozenTimer || 0,
                            x: parent.x + splitX * (daughterRadius * 2 + 3),
                            y: parent.y + splitY * (daughterRadius * 2 + 3),
                            vx: parent.vx + splitX * 170,
                            vy: parent.vy + splitY * 170,
                            radius: daughterRadius,
                            mass: daughterMass,
                            hitCooldown: 0.6
                        });
                    });
                    splitCells.push(...newCells);
                    orb.splitCount = currentCount + newCells.length;
                    addFloatingText(orb.x, orb.y, `${orb.splitCount} KUL!`, orb.data.accent, 20);
                    spawnParticles(orb.x, orb.y, orb.data.accent, 12 + currentCount, 200);
                    break;
                }
                case 'sniper': {
                    SoundEngine.sfx.gunshot();
                    projectiles.push({
                        type: 'bullet',
                        ownerIdx: orb.idx,
                        x: orb.x + dirX * (orb.radius + 10),
                        y: orb.y + dirY * (orb.radius + 10),
                        vx: dirX * 1770,
                        vy: dirY * 1770,
                        radius: 8,
                        damage: 150,
                        knockback: 260,
                        color: orb.data.accent,
                        bouncesLeft: 0,
                        pierce: false,
                        life: 2.5
                    });
                    break;
                }
                case 'medic': {
                    SoundEngine.sfx.magic();
                    const healed = Math.min(180, orb.maxHp - orb.hp);
                    orb.hp += healed;
                    orb.poisonTimer = 0;
                    orb.burnTimer = 0;
                    orb.slowTimer = 0;
                    orb.frozenTimer = 0;
                    spawnParticles(orb.x, orb.y, orb.data.accent, 24, 240, 0.65);
                    addFloatingText(
                        orb.x,
                        orb.y,
                        healed > 0 ? `+${Math.round(healed)} HP` : 'EFEKTY USUNIĘTE',
                        orb.data.accent,
                        18
                    );
                    break;
                }
            }
        }

        // ========================================================================
        // AKTUALIZACJA LOGIKI I FIZYKI (UPDATE LOOP)
        // ========================================================================
        function update(rawDt) {
            if (state === 'COUNTDOWN_AND_AIM') {
                countdownTimer -= rawDt;
                const ceilVal = Math.ceil(countdownTimer);
                if (ceilVal < lastCountdownInt && ceilVal >= 1) {
                    lastCountdownInt = ceilVal;
                    SoundEngine.sfx.countdownBeep(false);
                }

                // Obrót strzałki celowania (A/D dla P1, J/L dla P2)
                if (keys['KeyA']) orbs[0].aimAngle -= 2.8 * rawDt;
                if (keys['KeyD']) orbs[0].aimAngle += 2.8 * rawDt;
                if (keys['KeyJ']) orbs[1].aimAngle -= 2.8 * rawDt;
                if (keys['KeyL']) orbs[1].aimAngle += 2.8 * rawDt;

                updateCameras(rawDt);

                if (countdownTimer <= 0) {
                    launchCombat();
                }
                return;
            }

            if (state !== 'COMBAT' && state !== 'GAME_OVER') return;

            if (hitstopTimer > 0) {
                hitstopTimer -= rawDt;
                return;
            }

            const dt = slowMoTimer > 0 ? rawDt * 0.25 : rawDt;
            if (slowMoTimer > 0) slowMoTimer -= rawDt;

            // Mitoza przejmuje celowanie: wybierz najbliższą żywą kulkę przeciwnika.
            for (const orb of orbs) {
                const enemyCells = splitCells.filter(cell => cell.ownerIdx !== orb.idx);
                if (!enemyCells.length) continue;
                let nearest = enemyCells[0];
                let nearestDistance = Math.hypot(nearest.x - orb.x, nearest.y - orb.y);
                for (let i = 1; i < enemyCells.length; i++) {
                    const distance = Math.hypot(enemyCells[i].x - orb.x, enemyCells[i].y - orb.y);
                    if (distance < nearestDistance) {
                        nearest = enemyCells[i];
                        nearestDistance = distance;
                    }
                }
                orb.aimAngle = Math.atan2(nearest.y - orb.y, nearest.x - orb.x);
            }

            // 1. Aktualizacja kul graczy
            orbs.forEach((orb, idx) => {
                const enemy = getNearestEnemyTarget(orb);

                orb.cooldownTimer = Math.max(0, orb.cooldownTimer - dt);
                orb.swordAngle += (orb.whirlwindTimer > 0 ? 15 : 4.6) * dt;
                orb.scaleX += (1 - orb.scaleX) * Math.min(1, 14 * dt);
                orb.scaleY += (1 - orb.scaleY) * Math.min(1, 14 * dt);

                if (orb.slowTimer > 0) orb.slowTimer -= dt;
                if (orb.frozenTimer > 0) orb.frozenTimer -= dt;
                if (orb.whirlwindTimer > 0) orb.whirlwindTimer -= dt;
                if (orb.spearExtendTimer > 0) orb.spearExtendTimer -= dt;
                if (orb.holyChargeTimer > 0) orb.holyChargeTimer -= dt;

                if (orb.poisonTimer > 0) {
                    orb.poisonTimer -= dt;
                    orb.poisonTick -= dt;
                    if (orb.poisonTick <= 0) {
                        orb.poisonTick = 0.5;
                        dealDamage(enemy, orb, 16, '#4ade80', false);
                        spawnParticles(orb.x, orb.y, '#22c55e', 5, 90, 0.3);
                    }
                }

                if (orb.burnTimer > 0) {
                    orb.burnTimer -= dt;
                    orb.burnTick -= dt;
                    if (orb.burnTick <= 0) {
                        orb.burnTick = 0.5;
                        dealDamage(enemy, orb, 18, '#fb923c', false);
                        spawnParticles(orb.x, orb.y, '#f97316', 5, 100, 0.3);
                    }
                }

                if (orb.laserChargeTimer > 0) {
                    orb.laserTargetAngle = Math.atan2(enemy.y - orb.y, enemy.x - orb.x);
                    orb.laserChargeTimer -= dt;
                    if (orb.laserChargeTimer <= 0) {
                        SoundEngine.sfx.laser();
                        const la = orb.laserTargetAngle;
                        const x2 = orb.x + Math.cos(la) * (ARENA_RADIUS * 2.5);
                        const y2 = orb.y + Math.sin(la) * (ARENA_RADIUS * 2.5);
                        laserBeams.push({ x1: orb.x, y1: orb.y, x2, y2, timer: 0.25 });
                        triggerCameraShake(-1, 12);

                        const dx = x2 - orb.x;
                        const dy = y2 - orb.y;
                        const lenSq = dx * dx + dy * dy;
                        const t = Math.max(0, Math.min(1, ((enemy.x - orb.x) * dx + (enemy.y - orb.y) * dy) / lenSq));
                        const projX = orb.x + t * dx;
                        const projY = orb.y + t * dy;
                        if (Math.hypot(enemy.x - projX, enemy.y - projY) <= enemy.radius + 14) {
                            dealDamage(orb, enemy, 125, '#38bdf8', true);
                        }
                    }
                }

                if (orb.data.id === 'gunslinger' && orb.frozenTimer <= 0 && state === 'COMBAT') {
                    orb.passiveTimer -= dt;
                    if (orb.passiveTimer <= 0) {
                        orb.passiveTimer = 1.2 / (1 + 0.35 * orb.hatred);
                        SoundEngine.sfx.gunshot();
                        const a = orb.aimAngle;
                        projectiles.push({
                            type: 'bullet',
                            ownerIdx: orb.idx,
                            x: orb.x + Math.cos(a) * (orb.radius + 10),
                            y: orb.y + Math.sin(a) * (orb.radius + 10),
                            vx: Math.cos(a) * 780,
                            vy: Math.sin(a) * 780,
                            radius: 5,
                            damage: 28,
                            color: '#fcd34d',
                            bouncesLeft: 0,
                            pierce: false,
                            life: 1.8
                        });
                    }
                }

                if (orb.data.id === 'medic' && orb.frozenTimer <= 0 && state === 'COMBAT') {
                    orb.medicKnifeCooldown = Math.max(0, orb.medicKnifeCooldown - dt);
                    const knifeTipX = orb.x + Math.cos(orb.aimAngle) * (orb.radius + 20);
                    const knifeTipY = orb.y + Math.sin(orb.aimAngle) * (orb.radius + 20);
                    if (
                        orb.medicKnifeCooldown <= 0 &&
                        Math.hypot(enemy.x - knifeTipX, enemy.y - knifeTipY) <= enemy.radius + 8
                    ) {
                        orb.medicKnifeCooldown = 0.65;
                        SoundEngine.sfx.sword();
                        dealDamage(orb, enemy, 40, '#e2e8f0', false);
                        spawnParticles(knifeTipX, knifeTipY, '#e2e8f0', 8, 140, 0.3);
                    }
                }

                if (orb.data.id === 'pyromancer' && Math.hypot(orb.vx, orb.vy) > 430 && Math.random() < 0.35) {
                    hazards.push({
                        type: 'fire_trail',
                        ownerIdx: orb.idx,
                        x: orb.x,
                        y: orb.y,
                        radius: 26,
                        timer: 1.4
                    });
                }

                if (orb.frozenTimer <= 0) {
                    orb.aimAngle = Math.atan2(enemy.y - orb.y, enemy.x - orb.x);

                    let ix = 0;
                    let iy = 0;
                    if (idx === 0) {
                        if (keys['KeyW']) iy -= 1;
                        if (keys['KeyS']) iy += 1;
                        if (keys['KeyA']) ix -= 1;
                        if (keys['KeyD']) ix += 1;
                    } else {
                        if (keys['KeyI']) iy -= 1;
                        if (keys['KeyK']) iy += 1;
                        if (keys['KeyJ']) ix -= 1;
                        if (keys['KeyL']) ix += 1;
                    }

                    if (ix !== 0 || iy !== 0) {
                        const len = Math.hypot(ix, iy);
                        ix /= len;
                        iy /= len;
                        const steerForce = orb.data.id === 'electromancer' ? 760 : 560;
                        orb.vx += ix * steerForce * dt;
                        orb.vy += iy * steerForce * dt;
                    }
                }

                if (orb.data.id === 'paladin' && state === 'COMBAT') {
                    const swordX = orb.x + Math.cos(orb.swordAngle) * (orb.radius + 26);
                    const swordY = orb.y + Math.sin(orb.swordAngle) * (orb.radius + 26);
                    if (Math.hypot(enemy.x - swordX, enemy.y - swordY) <= enemy.radius + 14) {
                        if (!orb.swordHitCd || orb.swordHitCd <= 0) {
                            orb.swordHitCd = 0.45;
                            SoundEngine.sfx.sword();
                            dealDamage(orb, enemy, 42, '#fef08a', false);
                            spawnParticles(swordX, swordY, '#fef08a', 10, 180);
                        }
                    }
                    projectiles.forEach(p => {
                        if (p.ownerIdx !== orb.idx && Math.hypot(p.x - swordX, p.y - swordY) <= p.radius + 18) {
                            p.ownerIdx = orb.idx;
                            p.vx = -p.vx * 1.15;
                            p.vy = -p.vy * 1.15;
                            SoundEngine.sfx.sword();
                            spawnParticles(p.x, p.y, '#fef08a', 8, 160);
                        }
                    });
                }
                if (orb.swordHitCd > 0) orb.swordHitCd -= dt;

                if (orb.whirlwindTimer > 0 && state === 'COMBAT') {
                    const distToEnemy = Math.hypot(enemy.x - orb.x, enemy.y - orb.y);
                    if (distToEnemy < 240 && distToEnemy > 10) {
                        enemy.vx -= ((enemy.x - orb.x) / distToEnemy) * 320 * dt;
                        enemy.vy -= ((enemy.y - orb.y) / distToEnemy) * 320 * dt;
                    }
                    if (distToEnemy <= orb.radius + enemy.radius + 30) {
                        if (!orb.swordHitCd || orb.swordHitCd <= 0) {
                            orb.swordHitCd = 0.35;
                            SoundEngine.sfx.sword();
                            dealDamage(orb, enemy, 48, '#f87171', true);
                            spawnParticles((orb.x + enemy.x) / 2, (orb.y + enemy.y) / 2, '#ef4444', 12, 220);
                        }
                    }
                }

                if (orb.spearExtendTimer > 0 && state === 'COMBAT') {
                    const tipX = orb.x + Math.cos(orb.aimAngle) * (orb.radius * 2.75);
                    const tipY = orb.y + Math.sin(orb.aimAngle) * (orb.radius * 2.75);
                    if (Math.hypot(enemy.x - tipX, enemy.y - tipY) <= enemy.radius + 16) {
                        if (!orb.swordHitCd || orb.swordHitCd <= 0) {
                            orb.swordHitCd = 0.55;
                            SoundEngine.sfx.sword();
                            dealDamage(orb, enemy, 95, '#fde68a', true);
                        }
                    }
                }

                let speed = Math.hypot(orb.vx, orb.vy);
                const mult = getSpeedMultiplier(orb);
                const targetMin = MIN_SPEED * mult;
                const targetMax = MAX_SPEED * mult;

                if (speed < 1) {
                    const ra = Math.random() * Math.PI * 2;
                    orb.vx = Math.cos(ra) * targetMin;
                    orb.vy = Math.sin(ra) * targetMin;
                } else if (speed < targetMin) {
                    orb.vx = (orb.vx / speed) * targetMin;
                    orb.vy = (orb.vy / speed) * targetMin;
                } else if (speed > targetMax) {
                    orb.vx = (orb.vx / speed) * targetMax;
                    orb.vy = (orb.vy / speed) * targetMax;
                }

                orb.x += orb.vx * dt;
                orb.y += orb.vy * dt;

                const distFromCenter = Math.hypot(orb.x, orb.y);
                const maxAllowedDist = ARENA_RADIUS - orb.radius;
                if (distFromCenter > maxAllowedDist) {
                    const nx = orb.x / distFromCenter;
                    const ny = orb.y / distFromCenter;
                    orb.x = nx * maxAllowedDist;
                    orb.y = ny * maxAllowedDist;

                    const dot = orb.vx * nx + orb.vy * ny;
                    if (dot > 0) {
                        orb.vx -= 2 * dot * nx;
                        orb.vy -= 2 * dot * ny;
                        orb.scaleX = 0.76;
                        orb.scaleY = 1.24;
                        SoundEngine.sfx.wallBounce(Math.min(1.5, speed / 600));
                        spawnParticles(orb.x + nx * orb.radius, orb.y + ny * orb.radius, orb.data.accent, 8, 160, 0.3);
                    }
                }

                pillars.forEach(pil => {
                    const dx = orb.x - pil.x;
                    const dy = orb.y - pil.y;
                    const d = Math.hypot(dx, dy);
                    const minD = orb.radius + pil.radius;
                    if (d < minD && d > 0.001) {
                        const nx = dx / d;
                        const ny = dy / d;
                        orb.x = pil.x + nx * minD;
                        orb.y = pil.y + ny * minD;
                        const dot = orb.vx * nx + orb.vy * ny;
                        if (dot < 0) {
                            orb.vx -= 2 * dot * nx;
                            orb.vy -= 2 * dot * ny;
                            SoundEngine.sfx.wallBounce(0.9);
                        }
                    }
                });

                orb.trail.push({ x: orb.x, y: orb.y, hatred: orb.hatred });
                const maxTrail = Math.floor(12 + orb.hatred * 16);
                while (orb.trail.length > maxTrail) orb.trail.shift();
            });

            // 2. Zderzenie Kula–Kula
            const o1 = orbs[0];
            const o2 = orbs[1];
            const dx = o2.x - o1.x;
            const dy = o2.y - o1.y;
            const dist = Math.hypot(dx, dy);
            const minDist = o1.radius + o2.radius;

            if (dist < minDist && dist > 0.001) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = minDist - dist;

                const totalMass = o1.mass + o2.mass;
                o1.x -= nx * overlap * (o2.mass / totalMass);
                o1.y -= ny * overlap * (o2.mass / totalMass);
                o2.x += nx * overlap * (o1.mass / totalMass);
                o2.y += ny * overlap * (o1.mass / totalMass);

                const rvx = o2.vx - o1.vx;
                const rvy = o2.vy - o1.vy;
                const velAlongNormal = rvx * nx + rvy * ny;

                if (velAlongNormal < 0) {
                    const restitution = 1.04;
                    const impulse = (-(1 + restitution) * velAlongNormal) / (1 / o1.mass + 1 / o2.mass);

                    o1.vx -= (impulse / o1.mass) * nx;
                    o1.vy -= (impulse / o1.mass) * ny;
                    o2.vx += (impulse / o2.mass) * nx;
                    o2.vy += (impulse / o2.mass) * ny;

                    o1.scaleX = 0.72;
                    o1.scaleY = 1.28;
                    o2.scaleX = 0.72;
                    o2.scaleY = 1.28;

                    const impactSpeed = Math.abs(velAlongNormal);
                    const baseKinetic = 22 + impactSpeed * 0.055;

                    let dmg1to2 = baseKinetic * o1.mass;
                    let dmg2to1 = baseKinetic * o2.mass;

                    if (o1.data.id === 'berserker') dmg1to2 *= 1 + Math.hypot(o1.vx, o1.vy) / 900;
                    if (o2.data.id === 'berserker') dmg2to1 *= 1 + Math.hypot(o2.vx, o2.vy) / 900;
                    if (o1.data.id === 'spearman') dmg1to2 *= 1.3;
                    if (o2.data.id === 'spearman') dmg2to1 *= 1.3;
                    if (o1.data.id === 'golem') dmg1to2 *= 1.25;
                    if (o2.data.id === 'golem') dmg2to1 *= 1.25;
                    if (o1.holyChargeTimer > 0) { dmg1to2 += 75; dmg2to1 *= 0.2; }
                    if (o2.holyChargeTimer > 0) { dmg2to1 += 75; dmg1to2 *= 0.2; }
                    if (o1.data.id === 'toxic') o2.poisonTimer = Math.max(o2.poisonTimer, 1.5);
                    if (o2.data.id === 'toxic') o1.poisonTimer = Math.max(o1.poisonTimer, 1.5);

                    const heavy = impactSpeed > 650 || o1.holyChargeTimer > 0 || o2.holyChargeTimer > 0;
                    SoundEngine.sfx.orbClash(heavy);
                    spawnParticles((o1.x + o2.x) / 2, (o1.y + o2.y) / 2, '#ffffff', 18, 300);

                    dealDamage(o1, o2, dmg1to2, o1.data.accent, heavy);
                    dealDamage(o2, o1, dmg2to1, o2.data.accent, heavy);
                }
            }

            // 3. Aktualizacja pocisków
            for (let i = projectiles.length - 1; i >= 0; i--) {
                const p = projectiles[i];
                p.life -= dt;
                p.x += p.vx * dt;
                p.y += p.vy * dt;

                const dCenter = Math.hypot(p.x, p.y);
                if (dCenter >= ARENA_RADIUS - p.radius) {
                    if (p.bouncesLeft > 0) {
                        p.bouncesLeft--;
                        const nx = p.x / dCenter;
                        const ny = p.y / dCenter;
                        p.x = nx * (ARENA_RADIUS - p.radius - 2);
                        p.y = ny * (ARENA_RADIUS - p.radius - 2);
                        const dot = p.vx * nx + p.vy * ny;
                        p.vx -= 2 * dot * nx;
                        p.vy -= 2 * dot * ny;
                    } else {
                        if (p.type === 'cannonball') explodeCannonball(p);
                        if (p.type === 'fireball') explodeFireball(p);
                        projectiles.splice(i, 1);
                        continue;
                    }
                }

                if (!p.pierce) {
                    let hitPillar = false;
                    for (const pil of pillars) {
                        if (Math.hypot(p.x - pil.x, p.y - pil.y) <= p.radius + pil.radius) {
                            hitPillar = true;
                            break;
                        }
                    }
                    if (hitPillar) {
                        if (p.type === 'cannonball') explodeCannonball(p);
                        if (p.type === 'fireball') explodeFireball(p);
                        projectiles.splice(i, 1);
                        continue;
                    }
                }

                const target = orbs[1 - p.ownerIdx];
                const shooter = orbs[p.ownerIdx];
                const cellTarget = splitCells.find(cell => cell.ownerIdx !== p.ownerIdx &&
                    Math.hypot(p.x - cell.x, p.y - cell.y) <= p.radius + cell.radius);
                if (cellTarget) {
                    if (p.type === 'cannonball') explodeCannonball(p);
                    else if (p.type === 'fireball') explodeFireball(p);
                    else damageSplitCell(shooter, cellTarget, p.damage, p.color);
                    projectiles.splice(i, 1);
                    continue;
                }
                if (Math.hypot(p.x - target.x, p.y - target.y) <= p.radius + target.radius) {
                    if (target.data.id === 'golem' && Math.random() < 0.25) {
                        const returnDx = shooter.x - target.x;
                        const returnDy = shooter.y - target.y;
                        const returnDistance = Math.hypot(returnDx, returnDy) || 1;
                        const speed = Math.hypot(p.vx, p.vy) || 1;
                        const returnX = returnDx / returnDistance;
                        const returnY = returnDy / returnDistance;

                        p.ownerIdx = target.idx;
                        p.x = target.x + returnX * (target.radius + p.radius + 2);
                        p.y = target.y + returnY * (target.radius + p.radius + 2);
                        p.vx = returnX * speed;
                        p.vy = returnY * speed;
                        spawnParticles(p.x, p.y, '#a78bfa', 10, 180);
                        continue;
                    }

                    if (p.type === 'cannonball') {
                        explodeCannonball(p);
                    } else if (p.type === 'fireball') {
                        explodeFireball(p);
                        target.burnTimer = 2.5;
                    } else {
                        dealDamage(shooter, target, p.damage, p.color, false);
                        if (p.knockback) {
                            const ka = Math.atan2(p.vy, p.vx);
                            target.vx += Math.cos(ka) * p.knockback;
                            target.vy += Math.sin(ka) * p.knockback;
                        }
                        spawnParticles(p.x, p.y, p.color, 10, 180);
                    }
                    projectiles.splice(i, 1);
                    continue;
                }

                if (p.life <= 0) {
                    projectiles.splice(i, 1);
                }
            }

            // 4. Strefy zagrożenia
            for (let i = hazards.length - 1; i >= 0; i--) {
                const h = hazards[i];
                h.timer -= dt;
                for (const target of getEnemyTargets(h.ownerIdx)) {
                    if (Math.hypot(target.x - h.x, target.y - h.y) <= h.radius + target.radius * 0.7) {
                        if (h.type === 'slime') {
                            target.slowTimer = 0.25;
                            target.poisonTimer = Math.max(target.poisonTimer || 0, 2.0);
                        } else if (h.type === 'fire_trail') {
                            target.burnTimer = Math.max(target.burnTimer || 0, 1.2);
                        }
                    }
                }
                if (h.timer <= 0) hazards.splice(i, 1);
            }

            // 5. Czarne dziury, filary i upiory Nekromanty
            for (let i = blackHoles.length - 1; i >= 0; i--) {
                const bh = blackHoles[i];
                bh.timer -= dt;
                bh.tickTimer -= dt;
                const owner = orbs[bh.ownerIdx];
                for (const target of getEnemyTargets(bh.ownerIdx)) {
                    const dx = bh.x - target.x;
                    const dy = bh.y - target.y;
                    const dist = Math.hypot(dx, dy);
                    if (dist < bh.radius) target.slowTimer = Math.max(target.slowTimer || 0, 0.2);
                    if (dist < bh.radius && dist > 5) {
                        target.vx += (dx / dist) * 2200 * dt;
                        target.vy += (dy / dist) * 2200 * dt;
                    }
                    if (dist < 72 && bh.tickTimer <= 0) {
                        dealDamage(owner, target, 150, '#d8b4fe', false);
                    }
                }
                if (bh.tickTimer <= 0) bh.tickTimer = 0.25;
                if (bh.timer <= 0) blackHoles.splice(i, 1);
            }

            for (let i = pillars.length - 1; i >= 0; i--) {
                pillars[i].timer -= dt;
                if (pillars[i].timer <= 0) pillars.splice(i, 1);
            }

            for (let i = minions.length - 1; i >= 0; i--) {
                const m = minions[i];
                m.timer -= dt;
                const owner = orbs[m.ownerIdx];
                const target = getNearestEnemyTarget(owner);
                const a = Math.atan2(target.y - m.y, target.x - m.x);
                m.vx += Math.cos(a) * 900 * dt;
                m.vy += Math.sin(a) * 900 * dt;
                const ms = Math.hypot(m.vx, m.vy);
                if (ms > 470) {
                    m.vx = (m.vx / ms) * 470;
                    m.vy = (m.vy / ms) * 470;
                }
                m.x += m.vx * dt;
                m.y += m.vy * dt;

                if (Math.hypot(target.x - m.x, target.y - m.y) <= m.radius + target.radius) {
                    SoundEngine.sfx.cannon();
                    dealDamage(owner, target, 46, '#a78bfa', false);
                    owner.hp = Math.min(owner.maxHp, owner.hp + 18);
                    spawnParticles(m.x, m.y, '#a78bfa', 14, 210);
                    minions.splice(i, 1);
                    continue;
                }
                if (m.timer <= 0) minions.splice(i, 1);
            }

            for (const cell of splitCells) {
                const owner = orbs[cell.ownerIdx];
                const target = orbs[1 - cell.ownerIdx];
                if (!owner || !target) continue;

                cell.slowTimer = Math.max(0, (cell.slowTimer || 0) - dt);
                cell.frozenTimer = Math.max(0, (cell.frozenTimer || 0) - dt);
                if (cell.poisonTimer > 0) {
                    cell.poisonTimer -= dt;
                    cell.poisonTick -= dt;
                    if (cell.poisonTick <= 0) {
                        cell.poisonTick = 0.5;
                        dealDamage(target, cell, 16, '#4ade80', false);
                    }
                }
                if (cell.burnTimer > 0) {
                    cell.burnTimer -= dt;
                    cell.burnTick -= dt;
                    if (cell.burnTick <= 0) {
                        cell.burnTick = 0.5;
                        dealDamage(target, cell, 18, '#fb923c', false);
                    }
                }
                if (!splitCells.includes(cell)) continue;
                cell.hitCooldown = Math.max(0, cell.hitCooldown - dt);
                const speed = Math.hypot(cell.vx, cell.vy);
                const speedMultiplier = getSpeedMultiplier(cell);
                const minCellSpeed = MIN_SPEED * speedMultiplier;
                const maxCellSpeed = MAX_SPEED * speedMultiplier;
                if (speed < 1) {
                    const angle = Math.random() * Math.PI * 2;
                    cell.vx = Math.cos(angle) * minCellSpeed;
                    cell.vy = Math.sin(angle) * minCellSpeed;
                } else if (speed < minCellSpeed) {
                    cell.vx = (cell.vx / speed) * minCellSpeed;
                    cell.vy = (cell.vy / speed) * minCellSpeed;
                } else if (speed > maxCellSpeed) {
                    cell.vx = (cell.vx / speed) * maxCellSpeed;
                    cell.vy = (cell.vy / speed) * maxCellSpeed;
                }

                if (cell.frozenTimer <= 0) {
                    cell.x += cell.vx * dt;
                    cell.y += cell.vy * dt;
                }

                const distanceFromCenter = Math.hypot(cell.x, cell.y);
                const maxCloneDistance = ARENA_RADIUS - cell.radius;
                if (distanceFromCenter > maxCloneDistance) {
                    const nx = cell.x / distanceFromCenter;
                    const ny = cell.y / distanceFromCenter;
                    cell.x = nx * maxCloneDistance;
                    cell.y = ny * maxCloneDistance;
                    const dot = cell.vx * nx + cell.vy * ny;
                    if (dot > 0) {
                        cell.vx -= 2 * dot * nx;
                        cell.vy -= 2 * dot * ny;
                        const reflectedSpeed = Math.hypot(cell.vx, cell.vy);
                        const scatter = (Math.random() - 0.5) * 0.5;
                        const reflectedAngle = Math.atan2(cell.vy, cell.vx) + scatter;
                        cell.vx = Math.cos(reflectedAngle) * reflectedSpeed;
                        cell.vy = Math.sin(reflectedAngle) * reflectedSpeed;
                    }
                }

                pillars.forEach(pillar => {
                    const dx = cell.x - pillar.x;
                    const dy = cell.y - pillar.y;
                    const distance = Math.hypot(dx, dy);
                    const minDistance = cell.radius + pillar.radius;
                    if (distance < minDistance) {
                        const nx = distance > 0.001 ? dx / distance : 1;
                        const ny = distance > 0.001 ? dy / distance : 0;
                        cell.x = pillar.x + nx * minDistance;
                        cell.y = pillar.y + ny * minDistance;
                        const dot = cell.vx * nx + cell.vy * ny;
                        if (dot < 0) {
                            cell.vx -= 2 * dot * nx;
                            cell.vy -= 2 * dot * ny;
                        }
                    }
                });

                const dx = cell.x - target.x;
                const dy = cell.y - target.y;
                const distance = Math.hypot(dx, dy);
                const minDistance = cell.radius + target.radius;
                if (distance < minDistance && distance > 0.001) {
                    const nx = dx / distance;
                    const ny = dy / distance;
                    cell.x = target.x + nx * minDistance;
                    const relativeSpeed = (cell.vx - target.vx) * nx + (cell.vy - target.vy) * ny;
                    if (relativeSpeed < 0) {
                        const impulse = (-(1 + 1.04) * relativeSpeed) / (1 / cell.mass + 1 / target.mass);
                        cell.vx += (impulse / cell.mass) * nx;
                        cell.vy += (impulse / cell.mass) * ny;
                        target.vx -= (impulse / target.mass) * nx;
                        target.vy -= (impulse / target.mass) * ny;
                    }
                    if (cell.hitCooldown <= 0) {
                        cell.hitCooldown = 0.8;
                        if (owner.data.id === 'toxic') target.poisonTimer = Math.max(target.poisonTimer || 0, 1.5);
                        if (target.data.id === 'toxic') cell.poisonTimer = Math.max(cell.poisonTimer || 0, 1.5);
                        dealDamage(owner, target, 18, owner.data.accent, false);
                        spawnParticles(cell.x, cell.y, owner.data.accent, 8, 150, 0.35);
                    }
                }
            }

            for (let i = splitCells.length - 1; i >= 0; i--) {
                const cell = splitCells[i];
                const owner = orbs[cell.ownerIdx];
                if (!owner) continue;

                if (Math.hypot(cell.x - owner.x, cell.y - owner.y) < cell.radius + owner.radius) {
                    mergeSplitCells(cell.ownerIdx, owner, cell);
                    continue;
                }

                for (let j = i - 1; j >= 0; j--) {
                    const sibling = splitCells[j];
                    if (sibling.ownerIdx !== cell.ownerIdx) continue;
                    if (Math.hypot(cell.x - sibling.x, cell.y - sibling.y) < cell.radius + sibling.radius) {
                        mergeSplitCells(cell.ownerIdx, sibling, cell);
                        break;
                    }
                }
            }

            // 6. Cząsteczki, lasery, błyskawice i floating text
            for (let i = particles.length - 1; i >= 0; i--) {
                const pt = particles[i];
                pt.life -= dt;
                pt.x += pt.vx * dt;
                pt.y += pt.vy * dt;
                if (pt.life <= 0) particles.splice(i, 1);
            }

            for (let i = laserBeams.length - 1; i >= 0; i--) {
                laserBeams[i].timer -= dt;
                if (laserBeams[i].timer <= 0) laserBeams.splice(i, 1);
            }

            for (let i = lightningBolts.length - 1; i >= 0; i--) {
                lightningBolts[i].timer -= dt;
                if (lightningBolts[i].timer <= 0) lightningBolts.splice(i, 1);
            }

            for (let i = floatingTexts.length - 1; i >= 0; i--) {
                const ft = floatingTexts[i];
                ft.life -= dt;
                ft.y += ft.vy * dt;
                if (ft.life <= 0) floatingTexts.splice(i, 1);
            }

            updateCameras(rawDt);
        }

        function updateCameras(rawDt) {
            if (orbs.length < 2) return;

            const halfW = width / 2;
            const sepX = Math.abs(orbs[0].x - orbs[1].x);
            const sepY = Math.abs(orbs[0].y - orbs[1].y);

            if (forceFullArenaView) {
                isScreenMerged = true;
            } else {
                const hysteresis = isScreenMerged ? 24 : 0;
                const mergeThreshX = (halfW / 2) + ORB_RADIUS + hysteresis;
                const mergeThreshY = (height / 2) + ORB_RADIUS + hysteresis;
                isScreenMerged = (sepX <= mergeThreshX && sepY <= mergeThreshY);
            }

            const targetBlend = isScreenMerged ? 0.0 : 1.0;
            const blendSpeed = isScreenMerged ? 24.0 : 15.0;
            splitBlend += (targetBlend - splitBlend) * Math.min(1, blendSpeed * rawDt);
            if (splitBlend < 0.005) splitBlend = 0;
            if (splitBlend > 0.995) splitBlend = 1;

            let desiredZoom = 1.0;
            if (forceFullArenaView) {
                const fullW = ARENA_RADIUS * 2 + 120;
                const fullH = ARENA_RADIUS * 2 + 230;
                desiredZoom = Math.min(1.05, width / fullW, height / fullH);
            } else if (isScreenMerged) {
                const fitRatioX = (sepX + 260) / Math.max(400, width * 0.9);
                const fitRatioY = (sepY + 260) / Math.max(300, height * 0.86);
                desiredZoom = Math.max(0.82, Math.min(1.0, 1 / Math.max(1, fitRatioX, fitRatioY)));
            }
            sharedZoom += (desiredZoom - sharedZoom) * Math.min(1, 14.0 * rawDt);

            const focusX = forceFullArenaView ? 0 : (orbs[0].x + orbs[1].x) * 0.5;
            const focusY = forceFullArenaView ? 0 : (orbs[0].y + orbs[1].y) * 0.5;
            const camFollowSpeed = isScreenMerged ? 24.0 : 16.0;

            orbs.forEach((orb, idx) => {
                const cam = cameras[idx];
                const targetCamX = focusX + (orb.x - focusX) * splitBlend;
                const targetCamY = focusY + (orb.y - focusY) * splitBlend;
                cam.x += (targetCamX - cam.x) * Math.min(1, camFollowSpeed * rawDt);
                cam.y += (targetCamY - cam.y) * Math.min(1, camFollowSpeed * rawDt);
                cam.shake = Math.max(0, cam.shake - 38 * rawDt);
            });
        }

        function explodeCannonball(p) {
            SoundEngine.sfx.cannon();
            triggerCameraShake(-1, 14);
            spawnParticles(p.x, p.y, '#f97316', 28, 320);
            const shooter = orbs[p.ownerIdx];
            for (const target of getEnemyTargets(p.ownerIdx)) {
                if (Math.hypot(target.x - p.x, target.y - p.y) <= target.radius + 75) {
                    dealDamage(shooter, target, p.damage, '#fb923c', true);
                }
            }
            for (let k = 0; k < 8; k++) {
                const a = (Math.PI * 2 / 8) * k;
                projectiles.push({
                    type: 'shrapnel',
                    ownerIdx: p.ownerIdx,
                    x: p.x + Math.cos(a) * 18,
                    y: p.y + Math.sin(a) * 18,
                    vx: Math.cos(a) * 680,
                    vy: Math.sin(a) * 680,
                    radius: 5,
                    damage: 24,
                    color: '#fdba74',
                    bouncesLeft: 0,
                    pierce: false,
                    life: 0.75
                });
            }
        }

        function explodeFireball(p) {
            SoundEngine.sfx.cannon();
            spawnParticles(p.x, p.y, '#fb923c', 24, 280);
            const shooter = orbs[p.ownerIdx];
            for (const target of getEnemyTargets(p.ownerIdx)) {
                if (Math.hypot(target.x - p.x, target.y - p.y) <= target.radius + 70) {
                    dealDamage(shooter, target, p.damage, '#fb923c', true);
                    target.burnTimer = Math.max(target.burnTimer || 0, 2.5);
                }
            }
        }

        // ========================================================================
        // RENDEROWANIE SCENY (SPLIT-SCREEN + SCALANIE + HUD + WSKAŹNIKI)
        // ========================================================================
        function renderWorldForViewport(cam, vpX, vpY, vpW, vpH, zoom = 1.0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(vpX, vpY, vpW, vpH);
            ctx.clip();

            const shakeX = (Math.random() - 0.5) * cam.shake * 2;
            const shakeY = (Math.random() - 0.5) * cam.shake * 2;

            ctx.translate(vpX + vpW / 2 + shakeX, vpY + vpH / 2 + shakeY);
            ctx.scale(zoom, zoom);
            ctx.translate(-cam.x, -cam.y);

            ctx.fillStyle = '#09090b';
            ctx.fillRect(cam.x - vpW, cam.y - vpH, vpW * 2, vpH * 2);

            const arenaGrad = ctx.createRadialGradient(0, 0, 60, 0, 0, ARENA_RADIUS);
            arenaGrad.addColorStop(0, '#18181b');
            arenaGrad.addColorStop(0.75, '#121216');
            arenaGrad.addColorStop(1, '#1f1215');
            ctx.fillStyle = arenaGrad;
            ctx.beginPath();
            ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
            ctx.lineWidth = 1;
            const gridStep = 130;
            for (let gx = -ARENA_RADIUS; gx <= ARENA_RADIUS; gx += gridStep) {
                ctx.beginPath();
                ctx.moveTo(gx, -ARENA_RADIUS);
                ctx.lineTo(gx, ARENA_RADIUS);
                ctx.stroke();
            }
            for (let gy = -ARENA_RADIUS; gy <= ARENA_RADIUS; gy += gridStep) {
                ctx.beginPath();
                ctx.moveTo(-ARENA_RADIUS, gy);
                ctx.lineTo(ARENA_RADIUS, gy);
                ctx.stroke();
            }

            [220, 440].forEach(r => {
                ctx.strokeStyle = 'rgba(239, 68, 68, 0.1)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(0, 0, r, 0, Math.PI * 2);
                ctx.stroke();
            });

            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
            ctx.stroke();

            hazards.forEach(h => {
                ctx.save();
                if (h.type === 'slime') {
                    ctx.fillStyle = 'rgba(34, 197, 94, 0.34)';
                    ctx.strokeStyle = 'rgba(74, 222, 128, 0.7)';
                    ctx.lineWidth = 2.5;
                    ctx.beginPath();
                    ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.stroke();
                } else {
                    ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
                    ctx.beginPath();
                    ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            });

            blackHoles.forEach(bh => {
                ctx.save();
                const g = ctx.createRadialGradient(bh.x, bh.y, 8, bh.x, bh.y, bh.radius);
                g.addColorStop(0, '#000000');
                g.addColorStop(0.25, 'rgba(147, 51, 234, 0.65)');
                g.addColorStop(1, 'rgba(147, 51, 234, 0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(bh.x, bh.y, bh.radius, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = '#09090b';
                ctx.strokeStyle = '#e879f9';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(bh.x, bh.y, 24, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });

            pillars.forEach(pil => {
                ctx.save();
                ctx.fillStyle = '#57534e';
                ctx.strokeStyle = '#d6d3d1';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.arc(pil.x, pil.y, pil.radius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });

            orbs.forEach(orb => {
                for (let i = 0; i < orb.trail.length; i++) {
                    const t = orb.trail[i];
                    const ratio = (i + 1) / orb.trail.length;
                    ctx.fillStyle = orb.hatred > 0.45
                        ? `rgba(239, 68, 68, ${ratio * 0.28})`
                        : `${orb.data.color}33`;
                    ctx.beginPath();
                    ctx.arc(t.x, t.y, orb.radius * ratio * 0.85, 0, Math.PI * 2);
                    ctx.fill();
                }
            });

            minions.forEach(m => {
                ctx.fillStyle = '#a78bfa';
                ctx.beginPath();
                ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
                ctx.fill();
            });

            splitCells.forEach(cell => {
                const owner = orbs[cell.ownerIdx];
                if (!owner) return;
                drawOrbVisual(ctx, cell.x, cell.y, cell.radius, owner.data, {
                    aimAngle: Math.atan2(cell.vy, cell.vx),
                    swordAngle: performance.now() * 0.004,
                    playerIndex: cell.ownerIdx
                });
                const barWidth = Math.max(24, cell.radius * 1.5);
                ctx.fillStyle = '#18181b';
                ctx.fillRect(cell.x - barWidth / 2, cell.y - cell.radius - 9, barWidth, 4);
                ctx.fillStyle = '#22c55e';
                ctx.fillRect(cell.x - barWidth / 2, cell.y - cell.radius - 9, barWidth * (cell.hp / cell.maxHp), 4);
            });

            projectiles.forEach(p => {
                ctx.fillStyle = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
                ctx.fill();
            });

            laserBeams.forEach(lb => {
                ctx.save();
                ctx.strokeStyle = '#38bdf8';
                ctx.lineWidth = 16 * (lb.timer / 0.25);
                ctx.beginPath();
                ctx.moveTo(lb.x1, lb.y1);
                ctx.lineTo(lb.x2, lb.y2);
                ctx.stroke();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 5 * (lb.timer / 0.25);
                ctx.stroke();
                ctx.restore();
            });

            lightningBolts.forEach(bolt => {
                ctx.save();
                ctx.strokeStyle = '#fde047';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(bolt.x1, bolt.y1);
                const midX = (bolt.x1 + bolt.x2) / 2 + (Math.random() - 0.5) * 45;
                const midY = (bolt.y1 + bolt.y2) / 2 + (Math.random() - 0.5) * 45;
                ctx.lineTo(midX, midY);
                ctx.lineTo(bolt.x2, bolt.y2);
                ctx.stroke();
                ctx.restore();
            });

            orbs.forEach((orb, idx) => {
                drawOrbVisual(ctx, orb.x, orb.y, orb.radius, orb.data, {
                    aimAngle: orb.aimAngle,
                    swordAngle: orb.swordAngle,
                    hatred: orb.hatred,
                    scaleX: orb.scaleX,
                    scaleY: orb.scaleY,
                    whirlwind: orb.whirlwindTimer > 0,
                    spearExtend: orb.spearExtendTimer > 0,
                    holyCharge: orb.holyChargeTimer > 0,
                    frozen: orb.frozenTimer > 0,
                    laserCharging: orb.laserChargeTimer > 0 ? (0.4 - orb.laserChargeTimer) / 0.4 : 0,
                    playerIndex: idx
                });

                if (state === 'COUNTDOWN_AND_AIM') {
                    ctx.save();
                    ctx.translate(orb.x, orb.y);
                    ctx.rotate(orb.aimAngle);
                    ctx.strokeStyle = idx === 0 ? '#60a5fa' : '#fb7185';
                    ctx.fillStyle = idx === 0 ? '#60a5fa' : '#fb7185';
                    ctx.lineWidth = 4;
                    ctx.setLineDash([8, 6]);
                    ctx.beginPath();
                    ctx.moveTo(orb.radius + 10, 0);
                    ctx.lineTo(orb.radius + 95, 0);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.beginPath();
                    ctx.moveTo(orb.radius + 108, 0);
                    ctx.lineTo(orb.radius + 90, -9);
                    ctx.lineTo(orb.radius + 90, 9);
                    ctx.closePath();
                    ctx.fill();
                    ctx.restore();
                }

                ctx.font = 'bold 13px "Chakra Petch", sans-serif';
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.fillText(orb.name, orb.x, orb.y - orb.radius - 14);
            });

            particles.forEach(pt => {
                ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
                ctx.fillStyle = pt.color;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
                ctx.fill();
                ctx.globalAlpha = 1;
            });

            floatingTexts.forEach(ft => {
                ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
                ctx.font = `900 ${ft.size}px "Chakra Petch", sans-serif`;
                ctx.fillStyle = ft.color;
                ctx.textAlign = 'center';
                ctx.fillText(ft.text, ft.x, ft.y);
                ctx.globalAlpha = 1;
            });

            ctx.restore();
        }

        function renderOffscreenIndicator(playerIdx, vpX, vpY, vpW, vpH) {
            if (splitBlend < 0.25 || orbs.length < 2) return;
            const me = orbs[playerIdx];
            const enemy = orbs[1 - playerIdx];
            const cam = cameras[playerIdx];

            const relX = enemy.x - cam.x;
            const relY = enemy.y - cam.y;
            const margin = 38;

            if (Math.abs(relX) <= vpW / 2 - margin && Math.abs(relY) <= vpH / 2 - margin) return;

            const angle = Math.atan2(relY, relX);
            const maxX = vpW / 2 - margin;
            const maxY = vpH / 2 - margin;
            const scale = Math.min(
                Math.abs(maxX / (Math.cos(angle) || 0.0001)),
                Math.abs(maxY / (Math.sin(angle) || 0.0001))
            );

            const indX = vpX + vpW / 2 + Math.cos(angle) * scale;
            const indY = vpY + vpH / 2 + Math.sin(angle) * scale;
            const dist = Math.round(Math.hypot(enemy.x - me.x, enemy.y - me.y));

            ctx.save();
            ctx.globalAlpha = splitBlend;
            ctx.translate(indX, indY);
            ctx.rotate(angle);
            ctx.fillStyle = playerIdx === 0 ? '#f43f5e' : '#3b82f6';
            ctx.beginPath();
            ctx.moveTo(14, 0);
            ctx.lineTo(-10, -9);
            ctx.lineTo(-6, 0);
            ctx.lineTo(-10, 9);
            ctx.closePath();
            ctx.fill();
            ctx.rotate(-angle);

            ctx.font = 'bold 11px "Chakra Petch", sans-serif';
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.fillText(`${dist}m`, 0, 22);
            ctx.restore();
        }

        function renderHUD() {
            if (orbs.length < 2) return;

            orbs.forEach((orb, idx) => {
                const isLeft = idx === 0;
                const boxW = Math.min(315, width * 0.43);
                const boxX = isLeft ? 16 : width - boxW - 16;
                const boxY = 16;

                ctx.save();
                ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
                ctx.strokeStyle = isLeft ? 'rgba(59, 130, 246, 0.7)' : 'rgba(244, 63, 94, 0.7)';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(boxX, boxY, boxW, 98, 14);
                ctx.fill();
                ctx.stroke();

                ctx.font = 'bold 14px "Chakra Petch", sans-serif';
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'left';
                ctx.fillText(`${orb.name} • ${orb.data.name}`, boxX + 12, boxY + 21);

                const hpRatio = Math.max(0, orb.hp / orb.maxHp);
                ctx.fillStyle = '#27272a';
                ctx.fillRect(boxX + 12, boxY + 29, boxW - 24, 15);
                ctx.fillStyle = hpRatio > 0.35 ? '#22c55e' : '#ef4444';
                ctx.fillRect(boxX + 12, boxY + 29, (boxW - 24) * hpRatio, 15);
                ctx.strokeStyle = 'rgba(255,255,255,0.18)';
                ctx.lineWidth = 1;
                ctx.strokeRect(boxX + 12, boxY + 29, boxW - 24, 15);

                ctx.font = 'bold 11px "Inter", sans-serif';
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.fillText(`${Math.ceil(orb.hp)} / ${orb.maxHp} HP`, boxX + boxW / 2, boxY + 40);

                const hateRatio = Math.max(0, Math.min(1, orb.hatred));
                ctx.fillStyle = '#18181b';
                ctx.fillRect(boxX + 12, boxY + 49, boxW - 24, 15);
                if (hateRatio > 0) {
                    const hateGrad = ctx.createLinearGradient(boxX + 12, 0, boxX + boxW - 12, 0);
                    hateGrad.addColorStop(0, '#f97316');
                    hateGrad.addColorStop(0.5, '#ef4444');
                    hateGrad.addColorStop(1, '#b91c1c');
                    ctx.fillStyle = hateGrad;
                    ctx.fillRect(boxX + 12, boxY + 49, (boxW - 24) * hateRatio, 15);
                }
                ctx.strokeStyle = hateRatio > 0.5 ? 'rgba(248, 113, 113, 0.85)' : 'rgba(239, 68, 68, 0.45)';
                ctx.lineWidth = 1.2;
                ctx.strokeRect(boxX + 12, boxY + 49, boxW - 24, 15);

                ctx.font = 'bold 10px "Chakra Petch", sans-serif';
                ctx.fillStyle = '#fef2f2';
                ctx.textAlign = 'center';
                ctx.fillText(`🔥 NIENAWIŚĆ: ${Math.round(hateRatio * 100)}%`, boxX + boxW / 2, boxY + 60);

                const keyLabel = isLeft ? '[Z]' : '[M]';
                const cdReady = orb.cooldownTimer <= 0;
                ctx.font = 'bold 12px "Chakra Petch", sans-serif';
                ctx.textAlign = 'left';
                ctx.fillStyle = cdReady ? '#4ade80' : '#a1a1aa';
                const statusText = cdReady
                    ? `${keyLabel} ${orb.data.abilityName}: GOTOWE!`
                    : `${keyLabel} ${orb.data.abilityName}: ${orb.cooldownTimer.toFixed(1)}s`;
                ctx.fillText(statusText, boxX + 12, boxY + 84);
                ctx.restore();
            });

            const radarR = 44;
            const radarX = width / 2;
            const radarY = height - radarR - 14;
            ctx.save();
            ctx.fillStyle = 'rgba(9, 9, 11, 0.82)';
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.55)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(radarX, radarY, radarR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            orbs.forEach((orb, idx) => {
                const rx = radarX + (orb.x / ARENA_RADIUS) * (radarR - 6);
                const ry = radarY + (orb.y / ARENA_RADIUS) * (radarR - 6);
                ctx.fillStyle = idx === 0 ? '#3b82f6' : '#f43f5e';
                ctx.beginPath();
                ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
                ctx.fill();
            });
            ctx.restore();
        }

        function render() {
            ctx.clearRect(0, 0, width, height);

            if (state === 'MAIN_MENU' || state === 'LOBBY_SETUP') {
                const now = performance.now();
                const t = now * 0.0006;
                const grad = ctx.createRadialGradient(width / 2, height / 2, 40, width / 2, height / 2, Math.max(width, height) * 0.72);
                grad.addColorStop(0, '#2b090e');
                grad.addColorStop(0.55, '#12090d');
                grad.addColorStop(1, '#09090b');
                ctx.fillStyle = grad;
                ctx.fillRect(0, 0, width, height);

                for (let i = 1; i <= 5; i++) {
                    ctx.strokeStyle = i === 5 ? 'rgba(239, 68, 68, 0.28)' : 'rgba(239, 68, 68, 0.12)';
                    ctx.lineWidth = i === 5 ? 3 : 1.5;
                    ctx.beginPath();
                    ctx.arc(width / 2, height / 2, i * 110 + Math.sin(t * 2 + i) * 10, 0, Math.PI * 2);
                    ctx.stroke();
                }

                if (state === 'MAIN_MENU') {
                    const orbitR = Math.min(width, height) * 0.34;
                    const demoIdx1 = Math.floor(now / 4000) % ORB_CLASSES.length;
                    const demoIdx2 = (demoIdx1 + 7) % ORB_CLASSES.length;
                    const a1 = t * 1.4;
                    const a2 = a1 + Math.PI;

                    const x1 = width / 2 + Math.cos(a1) * orbitR;
                    const y1 = height / 2 + Math.sin(a1) * orbitR * 0.68;
                    const x2 = width / 2 + Math.cos(a2) * orbitR;
                    const y2 = height / 2 + Math.sin(a2) * orbitR * 0.68;

                    ctx.save();
                    ctx.globalAlpha = 0.55;
                    drawOrbVisual(ctx, x1, y1, 28 * (ORB_CLASSES[demoIdx1].visualScale || 1), ORB_CLASSES[demoIdx1], {
                        aimAngle: Math.atan2(y2 - y1, x2 - x1),
                        swordAngle: now * 0.004,
                        hatred: 0.5,
                        playerIndex: 0
                    });
                    drawOrbVisual(ctx, x2, y2, 28 * (ORB_CLASSES[demoIdx2].visualScale || 1), ORB_CLASSES[demoIdx2], {
                        aimAngle: Math.atan2(y1 - y2, x1 - x2),
                        swordAngle: -now * 0.004,
                        hatred: 0.75,
                        playerIndex: 1
                    });
                    ctx.restore();
                }
                return;
            }

            if (splitBlend <= 0.01) {
                renderWorldForViewport(cameras[0], 0, 0, width, height, sharedZoom);
            } else {
                const halfW = width / 2;
                const z = 1 - (1 - sharedZoom) * (1 - splitBlend);
                renderWorldForViewport(cameras[0], 0, 0, halfW, height, z);
                renderWorldForViewport(cameras[1], halfW, 0, halfW, height, z);

                renderOffscreenIndicator(0, 0, 0, halfW, height);
                renderOffscreenIndicator(1, halfW, 0, halfW, height);

                ctx.save();
                ctx.globalAlpha = splitBlend;
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(halfW, 0);
                ctx.lineTo(halfW, height);
                ctx.stroke();
                ctx.restore();
            }

            renderHUD();

            if (state === 'COUNTDOWN_AND_AIM') {
                ctx.save();
                ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
                ctx.fillRect(0, height * 0.36, width, 130);

                ctx.font = '900 68px "Chakra Petch", sans-serif';
                ctx.fillStyle = '#fbbf24';
                ctx.textAlign = 'center';
                ctx.fillText(Math.max(1, Math.ceil(countdownTimer)).toString(), width / 2, height * 0.36 + 72);

                ctx.font = 'bold 16px "Inter", sans-serif';
                ctx.fillStyle = '#f4f4f5';
                ctx.fillText('USTAW KĄT WYSTRZAŁU: Gracz 1 [A/D] • Gracz 2 [J/L]', width / 2, height * 0.36 + 108);
                ctx.restore();
            }
        }

        // ========================================================================
        // OBSŁUGA KLAWIATURY (INPUT SYSTEM)
        // ========================================================================
        function handleLobbyKey(pIdx, action) {
            const p = lobbyPlayers[pIdx];
            if (p.kbOpen) {
                const cols = window.innerWidth >= 640 ? 8 : 7;
                if (action === 'LEFT') p.kbIndex = (p.kbIndex - 1 + ALPHABET.length) % ALPHABET.length;
                if (action === 'RIGHT') p.kbIndex = (p.kbIndex + 1) % ALPHABET.length;
                if (action === 'UP') p.kbIndex = (p.kbIndex - cols + ALPHABET.length) % ALPHABET.length;
                if (action === 'DOWN') p.kbIndex = (p.kbIndex + cols) % ALPHABET.length;
                if (action === 'CONFIRM') {
                    LobbyActions.pressKey(pIdx, p.kbIndex);
                    return;
                }
                SoundEngine.sfx.uiMove();
                renderLobby();
                return;
            }

            if (action === 'UP') {
                p.focusRow = (p.focusRow + 2) % 3;
                SoundEngine.sfx.uiMove();
                renderLobby();
                document.getElementById(`lobbyFocus_${pIdx}_${p.focusRow}`)?.scrollIntoView({ block: 'nearest' });
            } else if (action === 'DOWN') {
                p.focusRow = (p.focusRow + 1) % 3;
                SoundEngine.sfx.uiMove();
                renderLobby();
                document.getElementById(`lobbyFocus_${pIdx}_${p.focusRow}`)?.scrollIntoView({ block: 'nearest' });
            } else if (action === 'CONFIRM') {
                if (p.focusRow === 0) LobbyActions.openKb(pIdx);
                else if (p.focusRow === 1) rollOrbForPlayer(pIdx);
                else if (p.focusRow === 2) toggleReady(pIdx);
            }
        }

        window.addEventListener('keydown', (e) => {
            keys[e.code] = true;

            if (state === 'MAIN_MENU' && /^[a-z]$/i.test(e.key)) {
                recentTypedKeys = (recentTypedKeys + e.key.toLowerCase()).slice(-'patodimitri'.length);
                if (recentTypedKeys === 'patodimitri') {
                    document.getElementById('btnSandbox')?.classList.remove('hidden');
                    recentTypedKeys = '';
                }
            } else if (state !== 'MAIN_MENU') {
                recentTypedKeys = '';
            }

            if (e.code === 'KeyN') {
                SoundEngine.toggleMute();
                return;
            }

            if (e.code === 'KeyV' && (state === 'COMBAT' || state === 'COUNTDOWN_AND_AIM')) {
                toggleFullArenaView();
                return;
            }

            if (e.code === 'Escape') {
                closeModals();
                return;
            }

            if (state === 'LOBBY_SETUP') {
                if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyZ', 'Space', 'KeyI', 'KeyK', 'KeyJ', 'KeyL', 'KeyM', 'Enter'].includes(e.code)) {
                    e.preventDefault();
                }
                // Gracz 1: WASD + Z / Spacja
                if (e.code === 'KeyW') handleLobbyKey(0, 'UP');
                if (e.code === 'KeyS') handleLobbyKey(0, 'DOWN');
                if (e.code === 'KeyA') handleLobbyKey(0, 'LEFT');
                if (e.code === 'KeyD') handleLobbyKey(0, 'RIGHT');
                if (e.code === 'KeyZ' || e.code === 'Space') handleLobbyKey(0, 'CONFIRM');

                // Gracz 2: IJKL + M / Enter
                if (e.code === 'KeyI') handleLobbyKey(1, 'UP');
                if (e.code === 'KeyK') handleLobbyKey(1, 'DOWN');
                if (e.code === 'KeyJ') handleLobbyKey(1, 'LEFT');
                if (e.code === 'KeyL') handleLobbyKey(1, 'RIGHT');
                if (e.code === 'KeyM' || e.code === 'Enter') handleLobbyKey(1, 'CONFIRM');
            } else if (state === 'COMBAT') {
                if (e.code === 'Space' || e.code === 'Enter') e.preventDefault();
                if (e.code === 'KeyZ' || e.code === 'Space') activateSpecialAbility(orbs[0]);
                if (e.code === 'KeyM' || e.code === 'Enter') activateSpecialAbility(orbs[1]);
            }
        });

        window.addEventListener('keyup', (e) => {
            keys[e.code] = false;
        });

        document.getElementById('btnMute').addEventListener('click', (e) => {
            e.currentTarget.blur();
            SoundEngine.toggleMute();
        });

        // Główna pętla animacji (60+ FPS)
        function gameLoop(now) {
            const rawDt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;

            update(rawDt);
            render();

            requestAnimationFrame(gameLoop);
        }

        window.addEventListener('load', () => {
            lastTime = performance.now();
            requestAnimationFrame(gameLoop);
        });

        return {
            goToLobby,
            openSandbox,
            openCatalog,
            openRules,
            closeModals,
            backToMenu,
            rematch,
            startCountdown,
            toggleFullArenaView,
            LobbyActions
        };
    })();

    window.Game = Game;
    window.LobbyActions = Game.LobbyActions;
