// controls.js — Keyboard, mouse pointer-lock, touch joystick & HUD button controls

import { wrapAngle } from "./world.js";

export function createControlsSystem({
    canvas,
    rainBtn,
    thunderBtn,
    boardBtn,
    povBtn,
    wavesBtn,
    touchPad,
    touchStick,
    onToggleRain,
    onToggleThunder,
    onToggleBoard,
    onTapWater,
    onResetHeadLook
}) {
    const keys = Object.create(null);
    let camYaw = 1.55;
    let camPitch = -0.25;
    let viewMode = 0; // 0 = 3rd-person back, 1 = 3rd-person front, 2 = 1st-person POV
    let wavesEnabled = true;

    let moveX = 0;
    let moveY = 0;
    let touchMoveId = null;
    let touchLookId = null;
    let lastLookX = 0;
    let lastLookY = 0;
    let lookActive = false;
    let lookDecayTimer = 0;
    let pointerDownPos = null;

    function syncButtons(boatInfo, envState) {
        if (rainBtn) rainBtn.classList.toggle("active", Boolean(envState?.rainEnabled));
        if (thunderBtn) thunderBtn.classList.toggle("active", Boolean(envState?.thunderStormEnabled));
        if (wavesBtn) {
            wavesBtn.textContent = `Waves: ${wavesEnabled ? "ON" : "OFF"}`;
            wavesBtn.classList.toggle("active", wavesEnabled);
        }
        if (povBtn) {
            povBtn.textContent = viewMode === 2 ? "POV: 1st" : viewMode === 1 ? "POV: Front" : "POV: 3rd";
        }
        if (boardBtn) {
            boardBtn.textContent = boatInfo?.inBoat ? "Exit Boat" : "Board Boat";
            boardBtn.classList.toggle("active", Boolean(boatInfo?.inBoat));
        }
    }

    function applyYawDelta(delta) {
        camYaw = wrapAngle(camYaw + delta);
    }

    function cycleViewMode() {
        viewMode = (viewMode + 1) % 3;
        onResetHeadLook?.();
        return viewMode;
    }

    window.addEventListener("keydown", (e) => {
        const code = e.code;
        keys[code] = true;
        if (code === "KeyR") onToggleRain?.();
        else if (code === "KeyT") onToggleThunder?.();
        else if (code === "KeyF") onToggleBoard?.();
        else if (code === "KeyV") cycleViewMode();
    });

    window.addEventListener("keyup", (e) => {
        keys[e.code] = false;
    });

    rainBtn?.addEventListener("click", () => onToggleRain?.());
    thunderBtn?.addEventListener("click", () => onToggleThunder?.());
    boardBtn?.addEventListener("click", () => onToggleBoard?.());
    povBtn?.addEventListener("click", () => cycleViewMode());
    wavesBtn?.addEventListener("click", () => {
        wavesEnabled = !wavesEnabled;
    });

    canvas?.addEventListener("pointerdown", (e) => {
        pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
        if (e.pointerType === "mouse") {
            lookActive = true;
            lookDecayTimer = 0.65;
            if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
                try { canvas.requestPointerLock(); } catch {}
            }
        }
    });

    window.addEventListener("pointermove", (e) => {
        if (document.pointerLockElement === canvas) {
            camYaw = wrapAngle(camYaw - e.movementX * 0.0032);
            camPitch = Math.max(-1.25, Math.min(1.25, camPitch + e.movementY * 0.0032));
            lookActive = true;
            lookDecayTimer = 0.65;
        } else if (e.pointerType === "mouse" && (e.buttons & 1)) {
            camYaw = wrapAngle(camYaw - e.movementX * 0.0042);
            camPitch = Math.max(-1.25, Math.min(1.25, camPitch + e.movementY * 0.0042));
            lookActive = true;
            lookDecayTimer = 0.65;
        }
    });

    window.addEventListener("pointerup", (e) => {
        if (pointerDownPos) {
            const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
            const dt = performance.now() - pointerDownPos.time;
            if (dist < 10 && dt < 280) {
                onTapWater?.(e.clientX, e.clientY, canvas.getBoundingClientRect());
            }
        }
        pointerDownPos = null;
    });

    function updateStickVisual(dx, dy) {
        if (!touchStick) return;
        const maxR = 34;
        const l = Math.hypot(dx, dy);
        const s = l > maxR ? maxR / l : 1;
        touchStick.style.transform = `translate(${(dx * s).toFixed(1)}px, ${(dy * s).toFixed(1)}px)`;
    }

    canvas?.addEventListener("touchstart", (e) => {
        for (const t of e.changedTouches) {
            const rect = touchPad?.getBoundingClientRect();
            const inPad = rect && t.clientX >= rect.left - 16 && t.clientX <= rect.right + 16 &&
                t.clientY >= rect.top - 16 && t.clientY <= rect.bottom + 16;
            if (inPad && touchMoveId === null) {
                touchMoveId = t.identifier;
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.5;
                const dx = t.clientX - cx;
                const dy = t.clientY - cy;
                moveX = Math.max(-1, Math.min(1, dx / 36));
                moveY = Math.max(-1, Math.min(1, dy / 36));
                updateStickVisual(dx, dy);
            } else if (touchLookId === null) {
                touchLookId = t.identifier;
                lastLookX = t.clientX;
                lastLookY = t.clientY;
                lookActive = true;
                lookDecayTimer = 0.65;
            }
        }
    }, { passive: true });

    window.addEventListener("touchmove", (e) => {
        for (const t of e.changedTouches) {
            if (t.identifier === touchMoveId && touchPad) {
                const rect = touchPad.getBoundingClientRect();
                const dx = t.clientX - (rect.left + rect.width * 0.5);
                const dy = t.clientY - (rect.top + rect.height * 0.5);
                moveX = Math.max(-1, Math.min(1, dx / 36));
                moveY = Math.max(-1, Math.min(1, dy / 36));
                updateStickVisual(dx, dy);
            } else if (t.identifier === touchLookId) {
                const dx = t.clientX - lastLookX;
                const dy = t.clientY - lastLookY;
                lastLookX = t.clientX;
                lastLookY = t.clientY;
                camYaw = wrapAngle(camYaw - dx * 0.0055);
                camPitch = Math.max(-1.25, Math.min(1.25, camPitch + dy * 0.0055));
                lookActive = true;
                lookDecayTimer = 0.65;
            }
        }
    }, { passive: true });

    function releaseTouches(e) {
        for (const t of e.changedTouches) {
            if (t.identifier === touchMoveId) {
                touchMoveId = null;
                moveX = 0;
                moveY = 0;
                updateStickVisual(0, 0);
            } else if (t.identifier === touchLookId) {
                touchLookId = null;
            }
        }
    }

    window.addEventListener("touchend", releaseTouches, { passive: true });
    window.addEventListener("touchcancel", releaseTouches, { passive: true });

    function sampleInput(dt) {
        if (lookDecayTimer > 0) {
            lookDecayTimer = Math.max(0, lookDecayTimer - dt);
            if (lookDecayTimer === 0) lookActive = false;
        }

        let kx = 0;
        let ky = 0;
        if (keys["KeyA"] || keys["ArrowLeft"]) kx -= 1;
        if (keys["KeyD"] || keys["ArrowRight"]) kx += 1;
        if (keys["KeyW"] || keys["ArrowUp"]) ky -= 1;
        if (keys["KeyS"] || keys["ArrowDown"]) ky += 1;

        const outMoveX = Math.abs(kx) > 0 ? kx : moveX;
        const outMoveY = Math.abs(ky) > 0 ? ky : moveY;
        const wantJump = Boolean(keys["Space"]);
        const wantDive = Boolean(keys["ShiftLeft"] || keys["ShiftRight"] || keys["KeyC"]);

        return {
            moveX: outMoveX,
            moveY: outMoveY,
            wantJump,
            wantDive,
            camYaw,
            camPitch,
            viewMode,
            lookActive,
            wavesEnabled
        };
    }

    return {
        sampleInput,
        applyYawDelta,
        cycleViewMode,
        getViewMode: () => viewMode,
        syncButtons
    };
}
