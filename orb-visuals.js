    /**
     * ============================================================================
     * FUNKCJA RYSUJĄCA KULĘ I JEJ UNIKALNĄ BROŃ (DLA ARENY ORAZ KATALOGU/LOBBY)
     * ============================================================================
     */
    function drawOrbVisual(ctx, x, y, radius, orbData, options = {}) {
        const {
            aimAngle = 0,
            swordAngle = 0,
            hatred = 0,
            scaleX = 1,
            scaleY = 1,
            whirlwind = false,
            spearExtend = false,
            holyCharge = false,
            frozen = false,
            laserCharging = 0,
            playerIndex = 0
        } = options;

        ctx.save();
        ctx.translate(x, y);

        // Aura Nienawiści (czerwona poświata przy niskim HP)
        if (hatred > 0.08) {
            const pulse = 1 + Math.sin(performance.now() * 0.015) * 0.08 * hatred;
            const grad = ctx.createRadialGradient(0, 0, radius * 0.6, 0, 0, radius * (1.35 + hatred * 0.55) * pulse);
            grad.addColorStop(0, `rgba(239, 68, 68, ${0.18 + hatred * 0.35})`);
            grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, radius * (1.4 + hatred * 0.55) * pulse, 0, Math.PI * 2);
            ctx.fill();
        }

        // Święta tarcza Paladyna
        if (holyCharge) {
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 14, aimAngle - 1.1, aimAngle + 1.1);
            ctx.stroke();
        }

        // Obwódka przynależności gracza (Niebieski vs Czerwony)
        ctx.save();
        ctx.rotate(aimAngle);
        ctx.scale(scaleX, scaleY);
        ctx.rotate(-aimAngle);

        // Korpus kuli
        const bodyGrad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, radius * 0.1, 0, 0, radius);
        bodyGrad.addColorStop(0, orbData.accent);
        bodyGrad.addColorStop(0.55, orbData.color);
        bodyGrad.addColorStop(1, '#09090b');

        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();

        // Pierścień gracza
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = playerIndex === 0 ? '#3b82f6' : '#f43f5e';
        ctx.stroke();

        // Charakterystyczne detale i bronie dla każdej klasy
        switch (orbData.id) {
            case 'toxic': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#14532d';
                ctx.fillRect(radius * 0.4, -7, radius * 0.75, 14);
                ctx.fillStyle = '#4ade80';
                ctx.beginPath();
                ctx.arc(-4, 0, radius * 0.42, 0, Math.PI * 2);
                ctx.fill();
                break;
            }
            case 'gravity': {
                ctx.rotate(swordAngle * 0.6);
                ctx.strokeStyle = '#e879f9';
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.ellipse(0, 0, radius * 1.48, radius * 0.45, 0.35, 0, Math.PI * 2);
                ctx.stroke();
                break;
            }
            case 'golem': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#a8a29e';
                ctx.strokeStyle = '#292524';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.roundRect(radius * 0.55, -radius * 0.85, 16, 16, 4);
                ctx.roundRect(radius * 0.55, radius * 0.85 - 16, 16, 16, 4);
                ctx.fill();
                ctx.stroke();
                break;
            }
            case 'gunslinger': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#d4d4d8';
                ctx.fillRect(radius * 0.5, -4, radius * 0.85, 8);
                ctx.fillStyle = '#78350f';
                ctx.beginPath();
                ctx.arc(0, 0, radius * 0.55, 0, Math.PI * 2);
                ctx.fill();
                break;
            }
            case 'cannoneer': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#18181b';
                ctx.strokeStyle = '#f97316';
                ctx.lineWidth = 2;
                ctx.fillRect(radius * 0.35, -11, radius * 0.95, 22);
                ctx.strokeRect(radius * 0.35, -11, radius * 0.95, 22);
                break;
            }
            case 'crossbow': {
                ctx.rotate(aimAngle);
                ctx.strokeStyle = '#a3e635';
                ctx.lineWidth = 3.5;
                ctx.beginPath();
                ctx.arc(radius * 0.45, 0, radius * 0.78, -1.15, 1.15);
                ctx.stroke();
                ctx.fillStyle = '#713f12';
                ctx.fillRect(radius * 0.2, -3, radius * 0.95, 6);
                break;
            }
            case 'laser': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#0ea5e9';
                ctx.fillRect(radius * 0.45, -6, radius * 0.85, 12);
                if (laserCharging > 0) {
                    ctx.fillStyle = '#ffffff';
                    ctx.beginPath();
                    ctx.arc(radius * 1.35, 0, 6 + laserCharging * 10, 0, Math.PI * 2);
                    ctx.fill();
                }
                break;
            }
            case 'paladin': {
                ctx.rotate(swordAngle);
                const dist = radius + 16;
                ctx.fillStyle = '#fef08a';
                ctx.strokeStyle = '#ca8a04';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(dist, -4);
                ctx.lineTo(dist + 34, 0);
                ctx.lineTo(dist, 4);
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
                ctx.fillRect(dist - 3, -10, 5, 20);
                break;
            }
            case 'berserker': {
                ctx.rotate(whirlwind ? swordAngle * 3.5 : aimAngle);
                const reach = whirlwind ? radius + 28 : radius + 14;
                ctx.fillStyle = '#e4e4e7';
                ctx.strokeStyle = '#991b1b';
                ctx.lineWidth = 2;
                [-1, 1].forEach(side => {
                    ctx.beginPath();
                    ctx.arc(0, side * reach, 13, 0, Math.PI);
                    ctx.fill();
                    ctx.stroke();
                });
                break;
            }
            case 'spearman': {
                ctx.rotate(aimAngle);
                const spearLen = spearExtend ? radius * 2.75 : radius * 1.65;
                ctx.strokeStyle = '#92400e';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(-radius * 0.4, 0);
                ctx.lineTo(spearLen, 0);
                ctx.stroke();
                ctx.fillStyle = '#f8fafc';
                ctx.beginPath();
                ctx.moveTo(spearLen + 14, 0);
                ctx.lineTo(spearLen - 4, -6);
                ctx.lineTo(spearLen - 4, 6);
                ctx.closePath();
                ctx.fill();
                break;
            }
            case 'assassin': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#f0abfc';
                [-10, 10].forEach(offsetY => {
                    ctx.beginPath();
                    ctx.moveTo(radius * 0.6, offsetY - 3);
                    ctx.lineTo(radius * 1.35, offsetY);
                    ctx.lineTo(radius * 0.6, offsetY + 3);
                    ctx.closePath();
                    ctx.fill();
                });
                break;
            }
            case 'pyromancer': {
                ctx.rotate(aimAngle);
                ctx.strokeStyle = '#9a3412';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(radius * 1.25, 0);
                ctx.stroke();
                ctx.fillStyle = '#fb923c';
                ctx.beginPath();
                ctx.arc(radius * 1.25, 0, 7, 0, Math.PI * 2);
                ctx.fill();
                break;
            }
            case 'cryomancer': {
                ctx.rotate(swordAngle * 0.5);
                ctx.fillStyle = '#cffafe';
                for (let i = 0; i < 4; i++) {
                    const a = (Math.PI / 2) * i;
                    ctx.beginPath();
                    ctx.arc(Math.cos(a) * (radius + 9), Math.sin(a) * (radius + 9), 4, 0, Math.PI * 2);
                    ctx.fill();
                }
                break;
            }
            case 'electromancer': {
                ctx.strokeStyle = '#fde047';
                ctx.lineWidth = 2;
                for (let i = 0; i < 3; i++) {
                    const a = swordAngle + i * 2.1;
                    ctx.beginPath();
                    ctx.moveTo(Math.cos(a) * radius * 0.7, Math.sin(a) * radius * 0.7);
                    ctx.lineTo(Math.cos(a + 0.3) * (radius + 10), Math.sin(a + 0.3) * (radius + 10));
                    ctx.stroke();
                }
                break;
            }
            case 'splitter': {
                ctx.strokeStyle = '#99f6e4';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(0, 0, radius * 0.72, -0.85, 0.85);
                ctx.stroke();
                ctx.fillStyle = '#ccfbf1';
                [-1, 1].forEach(side => {
                    ctx.beginPath();
                    ctx.arc(radius * 0.45, side * radius * 0.46, radius * 0.22, 0, Math.PI * 2);
                    ctx.fill();
                });
                break;
            }
            case 'sniper': {
                ctx.rotate(aimAngle);
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(radius * 0.35, -4, radius * 1.15, 8);
                ctx.strokeStyle = '#7dd3fc';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.arc(radius * 0.45, 0, radius * 0.28, 0, Math.PI * 2);
                ctx.stroke();
                ctx.fillRect(radius * 0.75, -8, 8, 4);
                break;
            }
            case 'medic': {
                ctx.fillStyle = '#f0fdf4';
                ctx.fillRect(-radius * 0.16, -radius * 0.62, radius * 0.32, radius * 1.24);
                ctx.fillRect(-radius * 0.62, -radius * 0.16, radius * 1.24, radius * 0.32);
                break;
            }
            case 'necromancer': {
                ctx.fillStyle = '#ede9fe';
                ctx.beginPath();
                ctx.arc(0, -2, 8, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#4c1d95';
                ctx.fillRect(-4, -3, 3, 3);
                ctx.fillRect(1, -3, 3, 3);
                break;
            }
        }

        ctx.restore();

        // Efekt zamrożenia (bryła lodu)
        if (frozen) {
            ctx.fillStyle = 'rgba(103, 232, 249, 0.45)';
            ctx.strokeStyle = '#cffafe';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.roundRect(-radius - 6, -radius - 6, (radius + 6) * 2, (radius + 6) * 2, 10);
            ctx.fill();
            ctx.stroke();
        }

        ctx.restore();
    }
