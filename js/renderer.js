/**
 * Renders the Mandelbrot and Julia set plots using a pool of Web Workers.
 * New views transform the previous frame immediately and refine in progressive passes.
 *
 * @namespace renderer
 */
let renderer = new function () {

    /** Pixel block sizes across progressive passes. */
    const PASSES = [8, 2, 1];

    /** Number of rows per worker chunk. */
    const ROWS = 32;

    /** Delay (ms) before showing the loading indicator. */
    const PATIENCE = 250;

    /** Zoom threshold below which standard float64 arithmetic is exact and faster. */
    const FLOAT64_ZOOM_LIMIT = 1e12;

    /** Sentinel value returned by workers for pixels already computed in an earlier pass. */
    const SKIP_PIXEL = -2;

    const workers = [];
    const pictures = [];
    const queue = [];

    let lastJob = 0;
    let lastRefId = 0;
    let colors;

    /** True when color mode is active, false for grayscale. */
    let isColored = false;

    /** Called with the plot index whenever its canvas updates. */
    this.onchange = function () { };

    /** Called with (plot, isWaiting) when rendering is slow or completes. */
    this.onwait = function () { };

    /**
     * Initializes or resizes the backing canvas and buffers for a plot.
     * @param {number} plot Index of the plot.
     * @param {number} size Logical CSS size of the plot.
     */
    this.resize = function (plot, size) {
        let pixels = Math.round(size * Math.min(window.devicePixelRatio || 1, 2));
        let canvas = document.createElement("canvas");
        canvas.width = canvas.height = pixels;
        let ctx = canvas.getContext("2d");

        let scratch = document.createElement("canvas");
        scratch.width = scratch.height = pixels;
        let scratchCtx = scratch.getContext("2d");

        let image = ctx.createImageData(pixels, pixels);
        let pixelBuffer = new Uint32Array(image.data.buffer);

        if (pictures[plot]) clearTimeout(pictures[plot].timer);
        pictures[plot] = {
            canvas: canvas,
            ctx: ctx,
            scratch: scratch,
            scratchCtx: scratchCtx,
            image: image,
            pixels: pixelBuffer,
            size: pixels,
            view: null,
            counts: new Int32Array(pixels * pixels)
        };
    };

    /**
     * Starts rendering a new view of a plot.
     * @param {number}  plot         Index of the plot.
     * @param {Object}  view         Center ({ x: bigint, y: bigint }) and zoom.
     * @param {Object}  c            Julia parameter c ({ x: bigint, y: bigint }) or null for Mandelbrot.
     * @param {number}  maxIteration Maximum iteration count.
     * @param {boolean} isDeep       True for progressive infinite-zoom rendering.
     */
    this.render = function (plot, view, c, maxIteration, isDeep) {
        let picture = pictures[plot];
        let isSame = picture.view && picture.c === c;

        // Reproject the previous frame immediately for smooth panning and zooming
        if (isSame) {
            picture.scratchCtx.clearRect(0, 0, picture.size, picture.size);
            picture.scratchCtx.drawImage(picture.canvas, 0, 0);
            let ratio = view.zoom / picture.view.zoom;
            let unit = picture.size * view.zoom / 4;
            let side = picture.size * ratio;
            picture.ctx.clearRect(0, 0, picture.size, picture.size);
            picture.ctx.drawImage(
                picture.scratch,
                (picture.size - side) / 2 + precise.toNumber(picture.view.x - view.x) * unit,
                (picture.size - side) / 2 - precise.toNumber(picture.view.y - view.y) * unit,
                side,
                side
            );
        }

        picture.view = { x: view.x, y: view.y, zoom: view.zoom };
        picture.c = c;
        picture.job = ++lastJob;
        picture.max = maxIteration;
        picture.isDone = false;
        picture.isDeep = isDeep && view.zoom > 1;
        picture.symmetry = getSymmetryMode(picture);

        forget(plot);
        clearTimeout(picture.timer);
        picture.timer = setTimeout(function () {
            renderer.onwait(plot, true);
        }, PATIENCE);

        ensureWorkers();

        if (view.zoom < FLOAT64_ZOOM_LIMIT) {
            enqueueChunks(plot, picture, true);
        } else {
            let side = 4 / view.zoom;
            let reference = picture.reference;
            let isNear = reference && reference.c === c && reference.max >= maxIteration &&
                Math.abs(precise.toNumber(view.x - reference.x)) < 50 * side &&
                Math.abs(precise.toNumber(view.y - reference.y)) < 50 * side;

            if (isNear) {
                enqueueChunks(plot, picture, false);
            } else {
                // Compute the high-precision reference orbit off the main thread
                let steps = Math.ceil(maxIteration * 1.3);
                let workBits = precise.bitsForZoom(view.zoom);
                queue.unshift({
                    type: "orbit",
                    job: picture.job,
                    plot: plot,
                    view: { x: view.x, y: view.y },
                    c: c ? { x: c.x, y: c.y } : null,
                    steps: steps,
                    workBits: workBits
                });
                giveJobs();
            }
        }

        this.onchange(plot);
    };

    /**
     * Returns the rendered canvas of a plot.
     * @param {number} plot Index of the plot.
     * @returns {HTMLCanvasElement}
     */
    this.getPicture = function (plot) {
        return pictures[plot].canvas;
    };

    /**
     * Updates the color palette (theme or color mode) and repaints completed plots instantly.
     * @param {boolean} newIsColored True if color mode is active.
     */
    this.setColors = function (newIsColored) {
        isColored = newIsColored;
        colors = createColors();
        pictures.forEach(function (picture, plot) {
            if (!picture.view) return;
            if (picture.isDone) {
                paintRows(picture, 0, picture.size);
                renderer.onchange(plot);
            } else {
                renderer.render(plot, picture.view, picture.c, picture.max, picture.isDeep);
            }
        });
    };

    /**
     * Determines whether the current view can exploit 2x symmetry (non-progressive full views).
     * Returns "horizontal" for centered Mandelbrot, "rotational" for centered Julia, or null.
     */
    function getSymmetryMode(picture) {
        if (picture.isDeep) return null;
        if (!picture.c && picture.view.y === 0n) return "horizontal";
        if (picture.c && picture.view.x === 0n && picture.view.y === 0n) return "rotational";
        return null;
    }

    /**
     * Broadcasts a reference orbit once to all workers so chunks do not clone it repeatedly.
     */
    function broadcastReference(reference) {
        let message = {
            type: "ref",
            refId: reference.id,
            first: reference.first,
            zero: reference.zero
        };
        for (let i = 0; i < workers.length; i++) {
            workers[i].postMessage(message);
        }
    }

    /**
     * Enqueues all row chunks for a plot's render passes.
     */
    function enqueueChunks(plot, picture, useFloat64) {
        let size = picture.size;
        let side = 4 / picture.view.zoom;
        let rowLimit = picture.symmetry ? Math.floor(size / 2) + 1 : size;

        let common = {
            type: "chunk",
            id: picture.job,
            plot: plot,
            size: size,
            scale: side / size,
            max: picture.max,
            isJulia: Boolean(picture.c),
            useFloat64: useFloat64
        };

        if (useFloat64) {
            common.center = {
                x: precise.toNumber(picture.view.x),
                y: precise.toNumber(picture.view.y)
            };
            common.cFloat = picture.c
                ? { x: precise.toNumber(picture.c.x), y: precise.toNumber(picture.c.y) }
                : null;
        } else {
            let reference = picture.reference;
            common.refId = reference.id;
            common.offset = {
                x: precise.toNumber(picture.view.x - reference.x),
                y: precise.toNumber(picture.view.y - reference.y)
            };
        }

        picture.missing = 0;
        let passes = picture.isDeep ? PASSES : [1];
        for (let p = 0; p < passes.length; p++) {
            let step = passes[p];
            let prevStep = p > 0 ? passes[p - 1] : 0;
            for (let from = 0; from < rowLimit; from += ROWS * step) {
                queue.push(Object.assign({}, common, {
                    step: step,
                    prevStep: prevStep,
                    from: from,
                    to: Math.min(from + ROWS * step, rowLimit)
                }));
                picture.missing++;
            }
        }

        // Prioritize orbit jobs first, then coarser passes across both plots
        queue.sort(function (a, b) {
            let aPriority = a.type === "orbit" ? 1000 : a.step;
            let bPriority = b.type === "orbit" ? 1000 : b.step;
            return bPriority - aPriority;
        });

        giveJobs();
    }

    /** Removes queued jobs belonging to a specific plot. */
    function forget(plot) {
        for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].plot === plot) queue.splice(i, 1);
        }
    }

    /** Spawns the worker pool up to hardware concurrency (leaving one core for the UI). */
    function ensureWorkers() {
        let maxWorkers = Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
        while (workers.length < maxWorkers) {
            let worker = new Worker("js/worker.js");
            worker.isBusy = false;
            worker.onmessage = function (event) {
                worker.isBusy = false;
                giveJobs();
                receive(event.data);
            };
            workers.push(worker);
        }
    }

    /** Dispatches queued jobs to idle workers. */
    function giveJobs() {
        for (let i = 0; i < workers.length; i++) {
            let worker = workers[i];
            if (!worker.isBusy && queue.length > 0) {
                worker.isBusy = true;
                worker.postMessage(queue.shift());
            }
        }
    }

    /** Handles a completed orbit or row-chunk message from a worker. */
    function receive(data) {
        let picture = pictures[data.plot];
        if (!picture || picture.job !== data.job) return;

        if (data.type === "orbit") {
            let reference = {
                id: ++lastRefId,
                x: picture.view.x,
                y: picture.view.y,
                c: picture.c,
                max: data.steps,
                first: data.first,
                zero: data.zero
            };
            picture.reference = reference;
            broadcastReference(reference);
            enqueueChunks(data.plot, picture, false);
            return;
        }

        let size = picture.size;
        let step = data.step;
        let from = data.from;
        let to = data.to;
        let counts = data.counts;
        let n = 0;

        for (let row = from; row < to; row += step) {
            let start = row * size;
            for (let column = 0; column < size; column += step) {
                let value = counts[n++];
                if (value === SKIP_PIXEL) continue;
                if (step === 1) {
                    picture.counts[start + column] = value;
                } else {
                    picture.counts.fill(value, start + column, start + Math.min(column + step, size));
                }
            }
            if (step > 1) {
                for (let copy = 1; copy < step && row + copy < size; copy++) {
                    picture.counts.copyWithin(start + copy * size, start, start + size);
                }
            }
        }

        // Mirror computed top-half rows onto the bottom half when 2x symmetry is active
        if (picture.symmetry) {
            mirrorRows(picture, from, to);
        }

        picture.missing--;

        if (!picture.isDeep) {
            if (picture.missing === 0) {
                picture.low = 0;
                picture.high = picture.max;
                paintRows(picture, 0, size);
            }
        } else if (step === PASSES[0]) {
            if (!picture.coarse || picture.coarse.job !== data.job) {
                picture.coarse = { job: data.job, values: [], rows: 0 };
            }
            for (let i = 0; i < counts.length; i++) {
                if (counts[i] >= 0) picture.coarse.values.push(counts[i]);
            }
            picture.coarse.rows += to - from;
            if (picture.coarse.rows < size) return;
            setContrast(picture);
            paintRows(picture, 0, size);
        } else if (picture.coarse && picture.coarse.job === data.job && picture.coarse.rows >= size) {
            paintRows(picture, from, to);
        }

        if (picture.missing === 0) {
            picture.isDone = true;
            clearTimeout(picture.timer);
            renderer.onwait(data.plot, false);
        }
        renderer.onchange(data.plot);
    }

    /** Mirrors rows [from, to) into the symmetric lower half of picture.counts. */
    function mirrorRows(picture, from, to) {
        let size = picture.size;
        let counts = picture.counts;
        let isRotational = picture.symmetry === "rotational";

        for (let row = from; row < to; row++) {
            let mirrorRow = size - row;
            if (mirrorRow <= row || mirrorRow >= size) continue;
            let srcStart = row * size;
            let dstStart = mirrorRow * size;

            if (isRotational) {
                counts[dstStart] = counts[srcStart];
                for (let col = 1; col < size; col++) {
                    counts[dstStart + (size - col)] = counts[srcStart + col];
                }
            } else {
                counts.copyWithin(dstStart, srcStart, srcStart + size);
            }
        }
    }

    /**
     * Computes adaptive contrast bounds [low, high] from the coarse pass for deep views.
     */
    function setContrast(picture) {
        let values = picture.coarse.values.sort(function (a, b) { return a - b; });
        let depth = Math.min(1, Math.log2(picture.view.zoom) / 6);
        let at = function (part) {
            let index = Math.floor(part * (values.length - 1));
            return values.length > 0 ? values[index] : 0;
        };
        picture.low = depth * at(0);
        picture.high = Math.max(picture.low + 8, picture.max + depth * (at(0.97) - picture.max));
    }

    /**
     * Maps iteration counts in rows [from, to) to RGBA pixels using the cached ImageData buffer.
     */
    function paintRows(picture, from, to) {
        let size = picture.size;
        let counts = picture.counts;
        let pixels = picture.pixels;
        let low = picture.low;
        let factor = 255 / (picture.high - low);
        let setColor = colors[256];
        let start = from * size;
        let end = to * size;

        for (let i = start; i < end; i++) {
            let count = counts[i];
            if (count < 0) {
                pixels[i] = setColor;
            } else {
                let index = Math.round((count - low) * factor);
                if (index < 0) index = 0;
                else if (index > 255) index = 255;
                pixels[i] = colors[index];
            }
        }
        picture.ctx.putImageData(picture.image, 0, 0, 0, from, size, to - from);
    }

    /**
     * Builds the 257-entry ABGR lookup table (256 escape shades + interior color).
     */
    function createColors() {
        let isLight = document.documentElement.dataset.theme === "light";
        let list = new Uint32Array(257);
        let packColor = function (r, g, b) {
            return (255 << 24 | Math.round(b * 255) << 16 | Math.round(g * 255) << 8 | Math.round(r * 255)) >>> 0;
        };

        for (let i = 0; i < 256; i++) {
            let ratio = i / 255;
            if (isColored) {
                let yellow = isLight ? 1 - ratio : ratio;
                let saturation = isLight ? 0.25 + ratio * 0.75 : 1;
                let brightness = isLight ? 1 - ratio * 0.2 : 0.25 + ratio * 0.75;
                list[i] = packColor(
                    brightness,
                    brightness * (1 - saturation * (1 - yellow)),
                    brightness * (1 - saturation)
                );
            } else {
                let brightness = 0.02 + ratio * 0.98;
                let grey = isLight ? 1 - brightness : brightness;
                list[i] = packColor(grey, grey, grey);
            }
        }
        list[256] = isLight ? packColor(1, 1, 1) : packColor(0, 0, 0);
        return list;
    }

    colors = createColors();
};
