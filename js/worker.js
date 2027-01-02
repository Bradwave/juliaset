/**
 * Web Worker for computing Mandelbrot and Julia escape iterations off the main thread.
 *
 * - For zooms below 1e12, uses a direct IEEE-754 float64 fast-path (with cardioid and
 *   period-2 bulb interior skip for the Mandelbrot set).
 * - For deeper zooms, computes reference orbits with dynamic-precision BigInt arithmetic
 *   and runs perturbation theory with rebasing, caching reference orbits per refId.
 */

const MAX_BITS = 440;
const SKIP_PIXEL = -2;

/** Cached reference orbits keyed by refId. */
let cachedRefs = new Map();

/**
 * Computes a high-precision reference orbit of f(z) = z^2 + c at dynamic bit precision.
 * @param {Object} z        Starting point ({ x: bigint, y: bigint }).
 * @param {Object} c        Parameter c ({ x: bigint, y: bigint }).
 * @param {number} steps    Maximum number of iterations.
 * @param {number} workBits Working fractional bit count.
 * @returns {Float64Array} Interleaved (x, y) coordinates.
 */
function computeOrbit(z, c, steps, workBits) {
    let drop = BigInt(MAX_BITS - workBits);
    let shift = BigInt(workBits);
    let invScale = 1 / (2 ** workBits);

    let x = drop > 0n ? (z.x >> drop) : z.x;
    let y = drop > 0n ? (z.y >> drop) : z.y;
    let cx = drop > 0n ? (c.x >> drop) : c.x;
    let cy = drop > 0n ? (c.y >> drop) : c.y;

    let orbit = new Float64Array(2 * (steps + 2));

    for (let i = 0; i < orbit.length; i += 2) {
        let a = orbit[i] = Number(x) * invScale;
        let b = orbit[i + 1] = Number(y) * invScale;
        if (a * a + b * b > 1e6) return orbit.slice(0, i + 2);

        let nextX = ((x * x - y * y) >> shift) + cx;
        let nextY = ((x * y) >> (shift - 1n)) + cy;
        x = nextX;
        y = nextY;
    }
    return orbit;
}

/**
 * Returns true if (cx, cy) lies inside the Mandelbrot main cardioid or period-2 bulb.
 * @param {number} cx Real part of c.
 * @param {number} cy Imaginary part of c.
 * @returns {boolean}
 */
function isInMandelbrotInterior(cx, cy) {
    let cy2 = cy * cy;
    let xm = cx - 0.25;
    let q = xm * xm + cy2;
    if (q * (q + xm) <= 0.25 * cy2) return true;
    let xp = cx + 1;
    return xp * xp + cy2 <= 0.0625;
}

/**
 * Computes escape counts for a chunk using standard IEEE-754 float64 arithmetic.
 */
function computeFloat64Chunk(job) {
    let size = job.size;
    let step = job.step;
    let prevStep = job.prevStep;
    let from = job.from;
    let to = job.to;
    let scale = job.scale;
    let half = size * 0.5;
    let centerX = job.center.x;
    let centerY = job.center.y;
    let isJulia = job.isJulia;
    let juliaCx = isJulia ? job.cFloat.x : 0;
    let juliaCy = isJulia ? job.cFloat.y : 0;
    let max = job.max;

    let columns = Math.ceil(size / step);
    let counts = new Int32Array(columns * Math.ceil((to - from) / step));
    let n = 0;

    for (let row = from; row < to; row += step) {
        let py = centerY - (row - half) * scale;
        let rowAlreadyComputed = prevStep > 0 && (row % prevStep === 0);

        for (let column = 0; column < size; column += step) {
            if (rowAlreadyComputed && (column % prevStep === 0)) {
                counts[n++] = SKIP_PIXEL;
                continue;
            }

            let px = centerX + (column - half) * scale;
            let zx, zy, cx, cy;

            if (isJulia) {
                zx = px;
                zy = py;
                cx = juliaCx;
                cy = juliaCy;
            } else {
                if (isInMandelbrotInterior(px, py)) {
                    counts[n++] = -1;
                    continue;
                }
                zx = 0;
                zy = 0;
                cx = px;
                cy = py;
            }

            let i = 0;
            while (i < max) {
                let zx2 = zx * zx;
                let zy2 = zy * zy;
                if (zx2 + zy2 > 4) break;
                zy = 2 * zx * zy + cy;
                zx = zx2 - zy2 + cx;
                i++;
            }

            counts[n++] = i < max ? i : -1;
        }
    }

    return counts;
}

/**
 * Computes escape counts for a chunk using perturbation theory with rebasing.
 */
function computePerturbationChunk(job, ref) {
    let size = job.size;
    let step = job.step;
    let prevStep = job.prevStep;
    let from = job.from;
    let to = job.to;
    let scale = job.scale;
    let half = size * 0.5;
    let offsetX = job.offset.x;
    let offsetY = job.offset.y;
    let isJulia = job.isJulia;
    let first = ref.first;
    let zero = ref.zero;
    let max = job.max;

    let columns = Math.ceil(size / step);
    let counts = new Int32Array(columns * Math.ceil((to - from) / step));
    let n = 0;

    for (let row = from; row < to; row += step) {
        let py = offsetY - (row - half) * scale;
        let rowAlreadyComputed = prevStep > 0 && (row % prevStep === 0);

        for (let column = 0; column < size; column += step) {
            if (rowAlreadyComputed && (column % prevStep === 0)) {
                counts[n++] = SKIP_PIXEL;
                continue;
            }

            let px = offsetX + (column - half) * scale;
            let dx = isJulia ? px : 0;
            let dy = isJulia ? py : 0;
            let cx = isJulia ? 0 : px;
            let cy = isJulia ? 0 : py;

            let orbit = isJulia ? first : zero;
            let end = orbit.length - 2;
            let k = 0;
            let i = 0;

            while (i < max) {
                let zx = 2 * orbit[k] + dx;
                let zy = 2 * orbit[k + 1] + dy;
                let newDx = zx * dx - zy * dy + cx;
                dy = zx * dy + zy * dx + cy;
                dx = newDx;
                k += 2;

                let x = orbit[k] + dx;
                let y = orbit[k + 1] + dy;
                let distance = x * x + y * y;
                if (distance > 4) break;
                i++;

                if (k >= end || distance < dx * dx + dy * dy) {
                    dx = x;
                    dy = y;
                    orbit = zero;
                    end = orbit.length - 2;
                    k = 0;
                }
            }

            counts[n++] = i < max ? i : -1;
        }
    }

    return counts;
}

onmessage = function (event) {
    let message = event.data;

    if (message.type === "ref") {
        // Keep cache bounded to recent reference orbits
        if (cachedRefs.size > 6) {
            let oldestKey = cachedRefs.keys().next().value;
            cachedRefs.delete(oldestKey);
        }
        cachedRefs.set(message.refId, { first: message.first, zero: message.zero });
        return;
    }

    if (message.type === "orbit") {
        let zeroPoint = { x: 0n, y: 0n };
        let first = message.c ? computeOrbit(message.view, message.c, message.steps, message.workBits) : null;
        let zero = computeOrbit(zeroPoint, message.c || message.view, message.steps, message.workBits);
        let transfers = first ? [first.buffer, zero.buffer] : [zero.buffer];
        postMessage({
            type: "orbit",
            job: message.job,
            plot: message.plot,
            steps: message.steps,
            first: first,
            zero: zero
        }, transfers);
        return;
    }

    let counts = message.useFloat64
        ? computeFloat64Chunk(message)
        : computePerturbationChunk(message, cachedRefs.get(message.refId));

    postMessage({
        type: "chunk",
        job: message.id,
        plot: message.plot,
        step: message.step,
        from: message.from,
        to: message.to,
        counts: counts
    }, [counts.buffer]);
};
