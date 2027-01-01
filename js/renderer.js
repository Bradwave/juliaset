/**
 * Pictures of the two sets. A new picture starts from the old one, moved and enlarged,
 * and gets sharper in a few passes while the workers count the iterations.
 *
 * @namespace renderer
 */
const renderer = new function () {

    /** Size in pixels of the squares, pass after pass. */
    const PASSES = [8, 2, 1];

    /** Number of rows in the job of a worker. */
    const ROWS = 32;

    /** Milliseconds before the loader appears. */
    const PATIENCE = 250;

    const workers = [];
    const pictures = [];
    const queue = [];
    let lastJob = 0;
    let colors;

    /** True if color mode is active, false otherwise. */
    let isColored = false;

    /** Called with the index of the plot when its picture changes. */
    this.onchange = () => { };

    /** Called with the index of the plot when it is slow, and when it is done. */
    this.onwait = () => { };

    /**
     * Prepares the picture of a plot.
     * @param {number} plot Index of the plot.
     * @param {number} size Size of the plot.
     */
    this.resize = (plot, size) => {
        const pixels = Math.round(size * Math.min(window.devicePixelRatio || 1, 2));
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = pixels;
        clearTimeout(pictures[plot]?.timer);
        pictures[plot] = { canvas, ctx: canvas.getContext("2d"), size: pixels, view: null, counts: new Int32Array(pixels * pixels) };
    }

    /**
     * Starts a new picture.
     * @param {number} plot          Index of the plot.
     * @param {Object} view          Center (precise) and zoom.
     * @param {Object} c             Point c of a Julia set (precise), nothing for the Mandelbrot set.
     * @param {number} maxIteration  Maximum number of iterations.
     * @param {boolean} isDeep       True for the infinite zoom: a picture that gets sharper, with colors made for the view.
     */
    this.render = (plot, view, c, maxIteration, isDeep) => {
        const picture = pictures[plot];
        const isSame = picture.view && picture.c === c;

        // The old picture, where it is now
        if (isSame) {
            const old = document.createElement("canvas");
            old.width = old.height = picture.size;
            old.getContext("2d").drawImage(picture.canvas, 0, 0);
            const ratio = view.zoom / picture.view.zoom;
            const unit = picture.size * view.zoom / 4;
            const side = picture.size * ratio;
            picture.ctx.clearRect(0, 0, picture.size, picture.size);
            picture.ctx.drawImage(old,
                (picture.size - side) / 2 + precise.toNumber(picture.view.x - view.x) * unit,
                (picture.size - side) / 2 - precise.toNumber(picture.view.y - view.y) * unit,
                side, side);
        }

        picture.view = { ...view };
        picture.c = c;
        picture.job = ++lastJob;
        picture.max = maxIteration;
        picture.isDone = false;

        // The precise orbit is good for all the points around it: a new one only when needed
        const side = 4 / view.zoom;
        const { reference } = picture;
        const isNear = reference && reference.c === c && reference.max >= maxIteration &&
            Math.abs(precise.toNumber(view.x - reference.x)) < 50 * side &&
            Math.abs(precise.toNumber(view.y - reference.y)) < 50 * side;

        if (!isNear) {
            // Some more iterations, for the next steps of the zoom
            const steps = Math.ceil(maxIteration * 1.3);
            const zero = { x: 0n, y: 0n };
            picture.reference = {
                x: view.x, y: view.y, c, max: steps,
                first: c && precise.orbit(view, c, steps),
                zero: precise.orbit(zero, c || view, steps)
            };
        }

        const { x, y, first, zero } = picture.reference;
        const common = {
            id: picture.job, plot, size: picture.size, scale: side / picture.size, max: maxIteration,
            offset: { x: precise.toNumber(view.x - x), y: precise.toNumber(view.y - y) },
            isJulia: !!c, first, zero
        };

        // The jobs of the picture before are useless now
        forget(plot);
        picture.missing = 0;
        picture.isDeep = isDeep && view.zoom > 1;
        (picture.isDeep ? PASSES : [1]).forEach(step => {
            for (let from = 0; from < picture.size; from += ROWS * step) {
                queue.push({ ...common, step, from, to: Math.min(from + ROWS * step, picture.size) });
                picture.missing++;
            }
        });
        // Large squares first, for both plots
        queue.sort((a, b) => b.step - a.step);

        clearTimeout(picture.timer);
        picture.timer = setTimeout(() => this.onwait(plot, true), PATIENCE);

        startWorkers();
        this.onchange(plot);
    }

    /**
     * Returns the picture of a plot.
     * @param {number} plot Index of the plot.
     */
    this.getPicture = (plot) => pictures[plot].canvas;

    /**
     * Changes the colors: of the theme, or of the color mode.
     * @param {boolean} newIsColored True if color mode is active, false otherwise.
     */
    this.setColors = (newIsColored) => {
        isColored = newIsColored;
        colors = createColors();
        pictures.forEach((picture, plot) => {
            if (!picture.view) return;
            if (picture.isDone) {
                paintRows(picture, 1, 0, picture.size);
                this.onchange(plot);
            } else {
                this.render(plot, picture.view, picture.c, picture.max, picture.isDeep);
            }
        });
    }

    /** Takes the jobs of a plot away from the queue. */
    const forget = (plot) => {
        for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].plot === plot) queue.splice(i, 1);
        }
    }

    const startWorkers = () => {
        // One processor is for the page
        const most = Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
        while (workers.length < most) {
            const worker = new Worker("js/worker.js");
            worker.onmessage = ({ data }) => {
                worker.isBusy = false;
                giveJobs();
                receive(data);
            };
            workers.push(worker);
        }
        giveJobs();
    }

    const giveJobs = () => {
        workers.forEach(worker => {
            if (!worker.isBusy && queue.length > 0) {
                worker.isBusy = true;
                worker.postMessage(queue.shift());
            }
        });
    }

    const receive = ({ job, plot, step, from, to, counts }) => {
        const picture = pictures[plot];

        // It was for another view
        if (picture.job !== job) return;

        // Fills the squares
        const { size } = picture;
        let n = 0;
        for (let row = from; row < to; row += step) {
            const start = row * size;
            for (let column = 0; column < size; column += step) {
                picture.counts.fill(counts[n++], start + column, start + Math.min(column + step, size));
            }
            for (let copy = 1; copy < step && row + copy < size; copy++) {
                picture.counts.copyWithin(start + copy * size, start, start + size);
            }
        }
        picture.missing--;

        // The first pass tells which numbers of iterations there are in this view
        if (!picture.isDeep) {
            // The picture appears all at once, like it always did
            if (picture.missing === 0) {
                picture.low = 0;
                picture.high = picture.max;
                paintRows(picture, 1, 0, size);
            }
        } else if (step === PASSES[0]) {
            picture.coarse = (picture.coarse && picture.coarse.job === job) ? picture.coarse : { job, values: [], rows: 0 };
            for (const count of counts) if (count >= 0) picture.coarse.values.push(count);
            picture.coarse.rows += to - from;
            if (picture.coarse.rows < size) return;
            setContrast(picture);
            paintRows(picture, 1, 0, size);
        } else if (picture.coarse?.job === job && picture.coarse.rows >= size) {
            paintRows(picture, step, from, to);
        }

        if (picture.missing === 0) {
            picture.isDone = true;
            clearTimeout(picture.timer);
            this.onwait(plot, false);
        }
        this.onchange(plot);
    }

    /**
     * Seen as a whole, a set goes from 0 to the maximum. In a deep view all the points
     * escape after many iterations: the colors are only for the numbers that are there.
     */
    const setContrast = (picture) => {
        const values = picture.coarse.values.sort((a, b) => a - b);
        const depth = Math.min(1, Math.log2(picture.view.zoom) / 6);
        const at = (part) => values[Math.floor(part * (values.length - 1))] ?? 0;
        picture.low = depth * at(0);
        picture.high = Math.max(picture.low + 8, picture.max + depth * (at(.97) - picture.max));
    }

    const paintRows = (picture, step, from, to) => {
        const { size, counts, low, high } = picture;
        const rows = to - from;
        const image = picture.ctx.createImageData(size, rows);
        const pixels = new Uint32Array(image.data.buffer);
        const factor = 255 / (high - low);
        for (let i = 0, j = from * size; i < pixels.length; i++, j++) {
            const count = counts[j];
            pixels[i] = count < 0 ? colors[256] : colors[Math.max(0, Math.min(255, Math.round((count - low) * factor)))];
        }
        picture.ctx.putImageData(image, 0, from);
    }

    /**
     * Colors from the points that escape at once to those that take longer, and the color of the set as last.
     */
    const createColors = () => {
        const isLight = document.documentElement.dataset.theme === "light";
        const list = new Uint32Array(257);
        const color = (r, g, b) => (255 << 24 | Math.round(b * 255) << 16 | Math.round(g * 255) << 8 | Math.round(r * 255)) >>> 0;

        for (let i = 0; i < 256; i++) {
            const ratio = i / 255;
            if (isColored) {
                // Dark: from red to yellow. Light: from pale yellow to red
                const yellow = isLight ? 1 - ratio : ratio;
                const saturation = isLight ? .25 + ratio * .75 : 1;
                const brightness = isLight ? 1 - ratio * .2 : .25 + ratio * .75;
                list[i] = color(brightness, brightness * (1 - saturation * (1 - yellow)), brightness * (1 - saturation));
            } else {
                const brightness = .02 + ratio * .98;
                const grey = isLight ? 1 - brightness : brightness;
                list[i] = color(grey, grey, grey);
            }
        }
        list[256] = isLight ? color(1, 1, 1) : color(0, 0, 0);
        return list;
    }

    colors = createColors();
}
