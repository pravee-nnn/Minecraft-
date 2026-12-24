// controls.js — Touch joystick, camera drag, tap-water, keyboard input, and HUD button wiring

export const QUALITY_PRESETS = [
    { name: "Low", qLevel: 0, dpr: 0.56 },
    { name: "High", qLevel: 1, dpr: 0.74 },
    { name: "Extreme", qLevel: 2, dpr: 0.92 }
];

export function createControls({
    canvas,
    stormAudio,
    onToggleRain,
    onToggleThunder,
    onToggleBoard,
    onCanBoardOrInBoat,
    onTapWater,
    onCameraDrag,
    onQualityChange
}) {
    let camYaw = 1.55;
    let camPitch = 0.25;
    let viewMode = 0;
    let wavesEnabled = true;
    let qualityIdx = 1;

    const unlockAudio = () => stormAudio.unlock();
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("touchstart", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio, { passive: true });

    // Board / Leave Boat button
    const boardBtn = document.getElementById("boardBtn");
    const boardLabel = document.getElementById("boardLabel");
    boardBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    boardBtn.onclick = (e) => {
        e.stopPropagation();
        stormAudio.unlock();
        onToggleBoard?.();
    };

    // Virtual Joystick
    let joyX = 0, joyY = 0, joyPointerId = null;
    const joyBase = document.getElementById("joyBase");
    const joyKnob = document.getElementById("joyKnob");
    const maxJoyR = 40;

    function updateJoystick(cx, cy) {
        const r = joyBase.getBoundingClientRect();
        let dx = cx - (r.left + r.width * 0.5);
        let dy = cy - (r.top + r.height * 0.5);
        const d = Math.hypot(dx, dy);
        if (d > maxJoyR) {
            dx = (dx / d) * maxJoyR;
            dy = (dy / d) * maxJoyR;
        }
        joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
        joyX = dx / maxJoyR;
        joyY = dy / maxJoyR;
    }

    joyBase.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        stormAudio.unlock();
        joyBase.setPointerCapture(e.pointerId);
        joyPointerId = e.pointerId;
        updateJoystick(e.clientX, e.clientY);
    });
    joyBase.addEventListener("pointermove", (e) => {
        if (e.pointerId !== joyPointerId) return;
        e.stopPropagation();
        updateJoystick(e.clientX, e.clientY);
    });
    const resetJoy = (e) => {
        if (e.pointerId !== joyPointerId) return;
        joyPointerId = null;
        joyX = 0;
        joyY = 0;
        joyKnob.style.transform = "translate(0,0)";
    };
    joyBase.addEventListener("pointerup", resetJoy);
    joyBase.addEventListener("pointercancel", resetJoy);

    // Jump & Dive Action Pad
    let jumpHeld = false, diveHeld = false;
    const jumpBtn = document.getElementById("jumpBtn");
    const diveBtn = document.getElementById("diveBtn");

    function bindHold(el, fn) {
        el.addEventListener("pointerdown", (e) => {
            e.stopPropagation();
            stormAudio.unlock();
            fn(true);
            el.classList.add("pressed");
        });
        const rel = () => {
            fn(false);
            el.classList.remove("pressed");
        };
        el.addEventListener("pointerup", rel);
        el.addEventListener("pointercancel", rel);
        el.addEventListener("pointerleave", rel);
    }
    bindHold(jumpBtn, (v) => { jumpHeld = v; });
    bindHold(diveBtn, (v) => { diveHeld = v; });

    // Keyboard
    const keys = new Set();
    window.addEventListener("keydown", (e) => {
        keys.add(e.code);
        if ((e.code === "KeyE" || e.code === "KeyF") && onCanBoardOrInBoat?.()) {
            boardBtn.click();
        }
    });
    window.addEventListener("keyup", (e) => keys.delete(e.code));

    // Camera Look Drag & Tap Water
    let lookPointerId = null, lastLX = 0, lastLY = 0, tapSX = 0, tapSY = 0, tapMoved = false;

    canvas.addEventListener("pointerdown", (e) => {
        stormAudio.unlock();
        if (lookPointerId !== null) return;
        canvas.setPointerCapture(e.pointerId);
        lookPointerId = e.pointerId;
        lastLX = e.clientX;
        lastLY = e.clientY;
        tapSX = e.clientX;
        tapSY = e.clientY;
        tapMoved = false;
    });

    canvas.addEventListener("pointermove", (e) => {
        if (e.pointerId !== lookPointerId) return;
        const dx = e.clientX - lastLX;
        const dy = e.clientY - lastLY;
        lastLX = e.clientX;
        lastLY = e.clientY;
        if (Math.hypot(e.clientX - tapSX, e.clientY - tapSY) > 6) {
            tapMoved = true;
            onCameraDrag?.();
        }
        camYaw -= dx * 0.0065;
        camPitch = Math.max(-1.35, Math.min(1.3, camPitch + dy * 0.0055));
    });

    canvas.addEventListener("pointerup", (e) => {
        if (e.pointerId === lookPointerId) {
            if (!tapMoved) onTapWater?.(e.clientX, e.clientY);
            lookPointerId = null;
        }
    });

    canvas.addEventListener("pointercancel", (e) => {
        if (e.pointerId === lookPointerId) lookPointerId = null;
    });

    // Top Control Buttons
    const rainBtn = document.getElementById("rainBtn");
    const thunderBtn = document.getElementById("thunderBtn");
    const viewBtn = document.getElementById("viewBtn");
    const soundBtn = document.getElementById("soundBtn");
    const waveBtn = document.getElementById("waves");
    const qualityBtn = document.getElementById("quality");
    const fullscreenBtn = document.getElementById("fullscreen");

    rainBtn.onclick = () => {
        stormAudio.unlock();
        const active = onToggleRain?.();
        rainBtn.classList.toggle("active", Boolean(active));
    };

    thunderBtn.onclick = () => {
        stormAudio.unlock();
        const active = onToggleThunder?.();
        thunderBtn.classList.toggle("active", Boolean(active));
    };

    const viewLabels = ["3rd Back", "3rd Front", "1st Person"];
    viewBtn.onclick = () => {
        viewMode = (viewMode + 1) % 3;
        viewBtn.textContent = viewLabels[viewMode];
        viewBtn.classList.toggle("active", viewMode !== 2);
    };

    soundBtn.onclick = () => {
        stormAudio.unlock();
        const next = !stormAudio.enabled;
        stormAudio.setEnabled(next);
        soundBtn.classList.toggle("active", next);
        soundBtn.style.opacity = next ? "1" : "0.55";
    };

    waveBtn.onclick = () => {
        wavesEnabled = !wavesEnabled;
        waveBtn.classList.toggle("active", wavesEnabled);
    };

    qualityBtn.onclick = () => {
        qualityIdx = (qualityIdx + 1) % QUALITY_PRESETS.length;
        qualityBtn.textContent = QUALITY_PRESETS[qualityIdx].name;
        onQualityChange?.(QUALITY_PRESETS[qualityIdx]);
    };

    fullscreenBtn.onclick = async () => {
        try {
            if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
            else await document.exitFullscreen();
        } catch {}
    };

    function getInput() {
        let moveX = joyX;
        let moveY = joyY;
        if (keys.has("KeyW") || keys.has("ArrowUp")) moveY -= 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) moveY += 1;
        if (keys.has("KeyA") || keys.has("ArrowLeft")) moveX -= 1;
        if (keys.has("KeyD") || keys.has("ArrowRight")) moveX += 1;

        const mag = Math.hypot(moveX, moveY);
        if (mag > 1) {
            moveX /= mag;
            moveY /= mag;
        }

        const wantJump = jumpHeld || keys.has("Space");
        const wantDive = diveHeld || keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("KeyC");
        return { moveX, moveY, wantJump, wantDive };
    }

    function updateBoardButton(boatInfo) {
        if (boatInfo.inBoat) {
            boardBtn.classList.add("visible", "in-boat");
            boardLabel.textContent = "Leave Boat";
        } else if (boatInfo.canBoard) {
            boardBtn.classList.add("visible");
            boardBtn.classList.remove("in-boat");
            boardLabel.textContent = "Board Boat";
        } else {
            boardBtn.classList.remove("visible", "in-boat");
        }
    }

    return {
        getInput,
        updateBoardButton,
        getCameraAngles: () => ({ camYaw, camPitch }),
        setCamYaw: (val) => { camYaw = val; },
        addCamYaw: (delta) => { camYaw += delta; },
        getViewMode: () => viewMode,
        isWavesEnabled: () => wavesEnabled,
        getQualityPreset: () => QUALITY_PRESETS[qualityIdx],
        isLookActive: () => lookPointerId !== null
    };
}
