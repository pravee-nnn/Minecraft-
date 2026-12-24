// main.js — WebGPU raymarched voxel + water + storm renderer with boat & Steve raster PBR passes

import { createWorldSystem } from "./world.js";
import { createAudioSystem } from "./audio.js";
import { createTextureSystem } from "./textures.js";
import { TERRAIN_WGSL_CODE } from "./terrain.js";
import { WATER_WGSL_CODE, createWaterSystem } from "./water.js";
import { ENVIRONMENT_WGSL_CODE, createEnvironmentSystem } from "./environment.js";
import { createBoatSystem } from "./assets/models/entity/boat/boat.js";
import { createSteveSystem, STEVE_WGSL_CODE } from "./assets/models/entity/steve/steve.js";
import { createControlsSystem } from "./controls.js";

const canvas = document.getElementById("c");
const statusEl = document.getElementById("status");
const texStatusEl = document.getElementById("texStatus");
const audioStatusEl = document.getElementById("audioStatus");
const rainBtn = document.getElementById("rainBtn");
const thunderBtn = document.getElementById("thunderBtn");
const boardBtn = document.getElementById("boardBtn");
const povBtn = document.getElementById("povBtn");
const wavesBtn = document.getElementById("wavesBtn");
const touchPad = document.getElementById("touchPad");
const touchStick = document.getElementById("touchStick");

const RAY_WGSL_SHADER = /* wgsl */ `
struct VSOut {
    @builtin(position) pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex fn vsMain(@builtin(vertex_index) vid: u32) -> VSOut {
    var p = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0)
    );
    var out: VSOut;
    out.pos = vec4<f32>(p[vid], 0.0, 1.0);
    out.uv = p[vid] * 0.5 + 0.5;
    return out;
}

@fragment fn fsMain(in: VSOut) -> @location(0) vec4<f32> {
    let ndc = in.uv * 2.0 - 1.0;
    let aspect = 16.0 / 9.0;
    let yaw = u.camAngles.x;
    let pitch = u.camAngles.y;

    let fwd = normalize(vec3<f32>(-sin(yaw) * cos(pitch), -sin(pitch), -cos(yaw) * cos(pitch)));
    let right = normalize(cross(fwd, vec3<f32>(0.0, 1.0, 0.0)));
    let up = cross(right, fwd);
    let rd = normalize(fwd * 1.15 + right * (ndc.x * aspect) + up * ndc.y);
    let ro = u.camPos.xyz;

    let hit = traceVoxelsFast(ro, rd, 64);
    var bestD = select(1e6, hit.dist, hit.hit);
    var col = renderSkyVolumetric(rd);
    if (hit.hit) {
        col = shadeSolidFast(hit, rd, false);
        let fogF = clamp(1.0 - exp(-hit.dist * hit.dist * mix(0.000036, 0.00010, u.boltData.z)), 0.0, 0.78);
        col = mix(col, evalFogColor(rd), fogF);
    }

    if (u.camPos.w < 0.5) {
        let sHit = traceSteve(ro, rd);
        if (sHit.hit && sHit.dist < bestD) {
            bestD = sHit.dist;
            col = shadeSteve(sHit, rd);
            let fogF = clamp(1.0 - exp(-sHit.dist * sHit.dist * mix(0.000036, 0.00010, u.boltData.z)), 0.0, 0.78);
            col = mix(col, evalFogColor(rd), fogF);
        }
    }

    let underCam = ro.y < WATER_Y;
    if (!underCam && rd.y < -0.001) {
        let wDist = (WATER_Y - ro.y) / rd.y;
        if (wDist > 0.0 && wDist < bestD) {
            let wPos = ro + rd * wDist;
            col = renderWaterAbove(wPos, rd, wDist);
            bestD = wDist;
        }
    } else if (underCam) {
        col = col + underwaterGodRays(ro, rd, bestD);
        if (rd.y > 0.001) {
            let wDist = (WATER_Y - ro.y) / rd.y;
            if (wDist > 0.0 && wDist < bestD) {
                let wPos = ro + rd * wDist;
                col = renderWaterUnderside(ro, rd, wPos, wDist);
            }
        }
    }

    if (u.camPos.w > 0.5) {
        let handHit = traceFirstPersonHands(ro, rd, yaw, pitch);
        if (handHit.hit && handHit.dist < bestD) {
            col = shadeSteve(handHit, rd);
        }
    }

    let rainAlpha = renderFallingRain(ro, rd, bestD);
    if (rainAlpha > 0.001) {
        let rainCol = mix(vec3<f32>(0.68, 0.77, 0.90), vec3<f32>(0.88, 0.92, 1.08), u.weather.z);
        col = mix(col, rainCol, rainAlpha);
    }

    let mapped = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), vec3<f32>(0.0), vec3<f32>(1.0));
    return vec4<f32>(pow(max(mapped, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.2)), 1.0);
}
`;

async function main() {
    if (!navigator.gpu) {
        if (statusEl) statusEl.textContent = "WebGPU not supported in this browser.";
        return;
    }

    const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    if (!adapter) {
        if (statusEl) statusEl.textContent = "No WebGPU adapter found.";
        return;
    }

    const device = await adapter.requestDevice();
    const context = canvas.getContext("webgpu");
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });

    const world = createWorldSystem();
    const stormAudio = createAudioSystem();
    const texSys = await createTextureSystem(device);
    if (texStatusEl) texStatusEl.textContent = texSys.statusText;

    const waterSys = createWaterSystem({ WATER_Y: world.WATER_Y });
    const envSys = createEnvironmentSystem({
        stormAudio,
        WATER_Y: world.WATER_Y,
        thunderBtn
    });

    const boatSys = createBoatSystem({
        device,
        format,
        WATER_Y: world.WATER_Y,
        WX: world.WX,
        WZ: world.WZ,
        isSolidAt: world.isSolidAt,
        spawnRipple: waterSys.spawnRipple,
        stormAudio
    });

    const steveSys = createSteveSystem({
        device,
        format,
        WATER_Y: world.WATER_Y,
        WX: world.WX,
        WZ: world.WZ,
        collidesPlayer: world.collidesPlayer,
        isSolidAt: world.isSolidAt,
        resolveBoatCollision: boatSys.resolvePlayerCollision,
        spawnRipple: waterSys.spawnRipple,
        stormAudio
    });

    const uniformFloats = 44 + 24 * 4; // 140 floats
    const uniformBuffer = device.createBuffer({
        label: "Main Ray Uniforms",
        size: uniformFloats * 4,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    const uniformData = new Float32Array(uniformFloats);

    const rayBindGroupLayout = device.createBindGroupLayout({
        entries: [
            { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: "uniform" } },
            { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: "filtering" } },
            { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "float", viewDimension: "2d-array" } }
        ]
    });

    const rayBindGroup = device.createBindGroup({
        layout: rayBindGroupLayout,
        entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: texSys.sampler },
            { binding: 2, resource: texSys.texView }
        ]
    });

    const fullWgsl = `${world.WORLD_WGSL_CODE}\n${TERRAIN_WGSL_CODE}\n${WATER_WGSL_CODE}\n${ENVIRONMENT_WGSL_CODE}\n${STEVE_WGSL_CODE}\n${RAY_WGSL_SHADER}`;
    const rayModule = device.createShaderModule({ label: "Ray Shader", code: fullWgsl });
    const rayPipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [rayBindGroupLayout] }),
        vertex: { module: rayModule, entryPoint: "vsMain" },
        fragment: { module: rayModule, entryPoint: "fsMain", targets: [{ format }] },
        primitive: { topology: "triangle-list" }
    });

    let depthTex = null;
    let depthView = null;
    let depthW = 0;
    let depthH = 0;

    function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        if (!depthTex || depthW !== w || depthH !== h) {
            if (depthTex) depthTex.destroy();
            depthW = w;
            depthH = h;
            depthTex = device.createTexture({
                label: "Main Depth Buffer",
                size: [w, h, 1],
                format: "depth24plus",
                usage: GPUTextureUsage.RENDER_ATTACHMENT
            });
            depthView = depthTex.createView();
        }
        boatSys.resize();
    }

    resize();
    window.addEventListener("resize", resize);

    let currentTime = 0;
    let lastBoatInfo = boatSys.getRenderState();
    let lastEnv = {
        rainEnabled: false,
        thunderStormEnabled: false,
        rainAmount: 0,
        surfaceWetness: 0,
        unifiedFill: 0,
        runoffFlow: 0,
        stormDark: 0,
        boltAzimuth: 1.55,
        boltSeed: 1,
        boltAge: -100,
        flash: 0,
        bolt: 0
    };

    const controls = createControlsSystem({
        canvas,
        rainBtn,
        thunderBtn,
        boardBtn,
        povBtn,
        wavesBtn,
        touchPad,
        touchStick,
        onToggleRain: () => {
            stormAudio.unlockAndPreload();
            envSys.toggleRain();
        },
        onToggleThunder: () => {
            stormAudio.unlockAndPreload();
            envSys.toggleThunder(currentTime);
        },
        onToggleBoard: () => {
            stormAudio.unlockAndPreload();
            const st = steveSys.getState();
            const res = boatSys.toggleBoard({ px: st.px, pz: st.pz });
            if (res) steveSys.applyBoardResult(res);
        },
        onTapWater: (cx, cy, rect) => {
            stormAudio.unlockAndPreload();
            const st = steveSys.getState();
            const cam = steveSys.computeCameraState({
                camYaw: controls.sampleInput(0.016).camYaw,
                camPitch: controls.sampleInput(0.016).camPitch,
                viewMode: controls.getViewMode(),
                inBoat: lastBoatInfo.inBoat
            });
            waterSys.triggerTapWater(cx, cy, rect, cam, st.py, stormAudio);
        },
        onResetHeadLook: () => steveSys.resetHeadFacingUser()
    });

    window.addEventListener("pointerdown", () => {
        stormAudio.unlockAndPreload();
        if (audioStatusEl) audioStatusEl.textContent = stormAudio.getStatusText();
    }, { once: false });

    let prevMs = performance.now();

    function frame(nowMs) {
        const dt = Math.min(0.05, Math.max(0.001, (nowMs - prevMs) * 0.001));
        prevMs = nowMs;
        currentTime += dt;
        waterSys.setTime(currentTime);

        resize();

        const inp = controls.sampleInput(dt);
        const stBefore = steveSys.getState();
        const boatInfo = boatSys.update(dt, currentTime, {
            px: stBefore.px,
            pz: stBefore.pz,
            moveX: inp.moveX,
            moveY: inp.moveY,
            wantJump: inp.wantJump,
            wavesEnabled: inp.wavesEnabled,
            rainAmount: lastEnv.rainAmount
        });
        lastBoatInfo = boatInfo;

        const steveUpdate = steveSys.update(dt, currentTime, {
            boatInfo,
            moveX: inp.moveX,
            moveY: inp.moveY,
            wantJump: inp.wantJump,
            wantDive: inp.wantDive,
            camYaw: inp.camYaw,
            camPitch: inp.camPitch,
            viewMode: inp.viewMode,
            lookActive: inp.lookActive
        });

        if (Math.abs(steveUpdate.camYawDelta) > 0.0001) {
            controls.applyYawDelta(steveUpdate.camYawDelta);
        }

        const cam = steveSys.computeCameraState({
            camYaw: inp.camYaw,
            camPitch: inp.camPitch,
            viewMode: inp.viewMode,
            inBoat: boatInfo.inBoat
        });

        const env = envSys.update(dt, currentTime, cam, stBefore.py);
        lastEnv = env;

        stormAudio.updateWeatherAudio(env.rainAmount, steveUpdate.headUnderwater);
        if (audioStatusEl) audioStatusEl.textContent = stormAudio.getStatusText();
        if (statusEl) statusEl.textContent = envSys.getStatusText(boatInfo);
        controls.syncButtons(boatInfo, env);

        const st = steveSys.getState();
        const activeRipples = waterSys.packActiveRipples(uniformData, 44, currentTime, cam);
        const firstPersonFlag = inp.viewMode === 2 ? 1.0 : 0.0;

        uniformData[0] = cam.x; uniformData[1] = cam.y; uniformData[2] = cam.z; uniformData[3] = firstPersonFlag;
        uniformData[4] = cam.lookYaw; uniformData[5] = cam.lookPitch; uniformData[6] = 1.0; uniformData[7] = activeRipples;
        uniformData[8] = st.px; uniformData[9] = st.py; uniformData[10] = st.pz; uniformData[11] = st.playerYaw;
        uniformData[12] = st.walkPhase; uniformData[13] = st.walkSpeed; uniformData[14] = steveUpdate.headRelYaw; uniformData[15] = st.headPitch;
        uniformData[16] = boatInfo.bx; uniformData[17] = boatInfo.by; uniformData[18] = boatInfo.bz; uniformData[19] = boatInfo.boatYaw;
        uniformData[20] = boatInfo.pitch; uniformData[21] = boatInfo.roll; uniformData[22] = boatInfo.paddleEquip; uniformData[23] = boatInfo.hideWgslBoat;
        uniformData[24] = boatInfo.inBoat ? 1.0 : 0.0; uniformData[25] = boatInfo.bodyLean; uniformData[26] = boatInfo.grabReach; uniformData[27] = 0.0;
        uniformData[28] = boatInfo.leftSweep; uniformData[29] = boatInfo.rightSweep; uniformData[30] = boatInfo.leftDip; uniformData[31] = boatInfo.rightDip;
        uniformData[32] = env.rainAmount; uniformData[33] = env.unifiedFill; uniformData[34] = env.flash; uniformData[35] = env.bolt;
        uniformData[36] = env.boltAzimuth; uniformData[37] = env.boltSeed; uniformData[38] = env.stormDark; uniformData[39] = env.boltAge;
        uniformData[40] = env.surfaceWetness; uniformData[41] = env.runoffFlow; uniformData[42] = currentTime; uniformData[43] = inp.wavesEnabled ? 1.0 : 0.0;

        device.queue.writeBuffer(uniformBuffer, 0, uniformData);

        const colorView = context.getCurrentTexture().createView();
        const enc = device.createCommandEncoder({ label: "Main Frame Encoder" });

        const rayPass = enc.beginRenderPass({
            colorAttachments: [{
                view: colorView,
                clearValue: { r: 0.05, g: 0.09, b: 0.14, a: 1.0 },
                loadOp: "clear",
                storeOp: "store"
            }]
        });
        rayPipeline && rayPass.setPipeline(rayPipeline);
        rayPass.setBindGroup(0, rayBindGroup);
        rayPass.draw(3);
        rayPass.end();

        boatSys.renderRasterPass(enc, colorView, canvas.width, canvas.height, {
            cam,
            boatInfo,
            rainAmount: env.rainAmount,
            unifiedFill: env.unifiedFill,
            flash: env.flash,
            bolt: env.bolt,
            stormDark: env.stormDark,
            wetness: env.surfaceWetness,
            depthView
        });

        steveSys.renderRasterPass(enc, colorView, canvas.width, canvas.height, {
            cam,
            boatInfo,
            viewMode: inp.viewMode,
            rainAmount: env.rainAmount,
            unifiedFill: env.unifiedFill,
            flash: env.flash,
            bolt: env.bolt,
            stormDark: env.stormDark,
            wetness: env.surfaceWetness,
            depthView
        });

        device.queue.submit([enc.finish()]);
        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}

main();
