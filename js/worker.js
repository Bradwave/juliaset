/**
 * Counts the iterations of f(z) = z^2 + c for some rows of a plot, away from the page, which stays responsive.
 *
 * Ordinary numbers have 16 digits, not enough for a deep zoom. So one orbit (the reference) is computed
 * with all the digits (precise.js), and here only the difference d between each point and the reference:
 *     d -> 2 * Z * d + d^2 + (difference between the two c)
 * When the point gets closer to 0 than to the reference, the difference restarts from the orbit of 0.
 */
onmessage = ({ data: job }) => {
    const { size, step, from, to, scale, offset, isJulia, first, zero, max } = job;
    const columns = Math.ceil(size / step);
    const counts = new Int32Array(columns * Math.ceil((to - from) / step));
    let n = 0;

    for (let row = from; row < to; row += step) {
        for (let column = 0; column < size; column += step) {
            // Difference between this point and the first of the reference
            const px = offset.x + (column - size / 2) * scale;
            const py = offset.y - (row - size / 2) * scale;

            // Julia: the starting points are different. Mandelbrot: c is different
            let dx = isJulia ? px : 0, dy = isJulia ? py : 0;
            const cx = isJulia ? 0 : px, cy = isJulia ? 0 : py;

            let orbit = isJulia ? first : zero;
            let end = orbit.length - 2;
            let k = 0, i = 0;

            while (i < max) {
                const zx = 2 * orbit[k] + dx, zy = 2 * orbit[k + 1] + dy;
                const newDx = zx * dx - zy * dy + cx;
                dy = zx * dy + zy * dx + cy;
                dx = newDx;
                k += 2;

                const x = orbit[k] + dx, y = orbit[k + 1] + dy;
                const distance = x * x + y * y;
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

            // -1 if it never escapes
            counts[n++] = i < max ? i : -1;
        }
    }

    postMessage({ job: job.id, plot: job.plot, step, from, to, counts }, [counts.buffer]);
}
