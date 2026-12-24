// textures.js — Block, farmland & Steve PBR texture array loader (assets/textures/block/ + assets/textures/entity/steve/)

export async function createTextureSystem(device) {
    const layers = 33;
    const size = 256;

    const texArray = device.createTexture({
        label: "Voxel & Steve PBR Array",
        size: [size, size, layers],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });

    const sampler = device.createSampler({
        magFilter: "linear",
        minFilter: "linear",
        mipmapFilter: "linear",
        addressModeU: "repeat",
        addressModeV: "repeat"
    });

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    function paintFallback(layer) {
        ctx.clearRect(0, 0, size, size);
        if (layer === 2) {
            ctx.fillStyle = "#5c3f26";
        } else if (layer === 31) {
            ctx.fillStyle = "rgb(128,128,255)";
        } else if (layer === 32) {
            ctx.fillStyle = "rgb(220,185,128)";
        } else if (layer >= 13 && layer <= 30) {
            ctx.fillStyle = "#c99a7b";
        } else {
            ctx.fillStyle = "#6e7378";
        }
        ctx.fillRect(0, 0, size, size);
    }

    async function loadCandidate(names) {
        const prefixes = [
            "./assets/textures/block/",
            "assets/textures/block/",
            "./assets/textures/entity/steve/",
            "assets/textures/entity/steve/",
            "./farmland/",
            "./steve/",
            "./",
            ""
        ];
        for (const name of names) {
            for (const pre of prefixes) {
                try {
                    const res = await fetch(`${pre}${name}`);
                    if (!res.ok) continue;
                    return await createImageBitmap(await res.blob());
                } catch {}
            }
        }
        return null;
    }

    async function uploadLayer(layer, names) {
        paintFallback(layer);
        const bmp = await loadCandidate(names);
        if (bmp) {
            ctx.clearRect(0, 0, size, size);
            ctx.drawImage(bmp, 0, 0, size, size);
            bmp.close();
        }
        device.queue.copyExternalImageToTexture(
            { source: canvas },
            { texture: texArray, origin: [0, 0, layer] },
            [size, size]
        );
        return Boolean(bmp);
    }

    let loadedCount = 0;
    const jobs = [
        [0, ["seasoiltop.png"]],
        [1, ["seasoilside.png"]],
        [2, ["1000201365_basecolor.png", "1000201365__Png_albedo.png", "farmlandtop.png"]],
        [3, ["Podzoltop.png", "podzoltop.png", "bottomgrass.png"]],
        [4, ["Podzolside.png", "podzolside.png", "farmlandside.png"]],
        [5, ["1000200237_basecolor.png", "1000200235_basecolor.png"]],
        [6, ["1000200237_normal.png"]],
        [7, ["1000200237_ao.png"]],
        [8, ["1000200237_roughness.png"]],
        [9, ["1000200237_metallic.png"]],
        [10, ["1000200237_height.png"]],
        [11, ["1000200237_bump.png"]],
        [12, ["bottomgrass.png"]],
        // Steve 7-map PBR set (1000217732_*)
        [13, ["1000217732_basecolor.png"]],
        [14, ["1000217732_normal.png"]],
        [15, ["1000217732_roughness.png"]],
        [16, ["1000217732_basecolor.png"]],
        [17, ["1000217732_normal.png"]],
        [18, ["1000217732_ao.png"]],
        [19, ["1000217732_basecolor.png"]],
        [20, ["1000217732_normal.png"]],
        [21, ["1000217732_height.png"]],
        [22, ["1000217732_basecolor.png"]],
        [23, ["1000217732_normal.png"]],
        [24, ["1000217732_bump.png"]],
        [25, ["1000217732_basecolor.png"]],
        [26, ["1000217732_normal.png"]],
        [27, ["1000217732_metallic.png"]],
        [28, ["1000217732_basecolor.png"]],
        [29, ["1000217732_normal.png"]],
        [30, ["1000217732_ao.png"]],
        // Farmland PBR maps
        [31, ["1000201365_normal.png", "1000201365__Png_normal.png"]],
        [32, ["1000201365_ao.png", "1000201365_height.png", "1000201365_bump.png"]]
    ];

    const results = await Promise.all(jobs.map(([l, names]) => uploadLayer(l, names)));
    loadedCount = results.filter(Boolean).length;

    canvas.width = 1;
    canvas.height = 1;

    return {
        texArray,
        texView: texArray.createView({ dimension: "2d-array" }),
        sampler,
        loadedCount,
        totalCount: layers,
        statusText: `Textures: ${loadedCount}/${layers} loaded`
    };
}
