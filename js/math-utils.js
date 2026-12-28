/**
 * Mathematical utilities.
 *
 * @namespace mathUtils
 * @memberof  global
 * 
 */
let mathUtils = new function () {

    /** Maximum numbers of iterations for f(z) = z^2 + c.
     * @type {number} */
    let maxIteration = 80;

    /**
     * Gets the maximum number of iterations.
     * @returns {number} Maximum number of iteration.
     */
    this.getMaxIteration = () => {
        return maxIteration;
    }

    /**
     * Sets the maximum number of iterations.
     * @param {number} maxIteration Maximum number of iteration.
     */
    this.setMaxIteration = (newMaxIteration) => {
        maxIteration = newMaxIteration;
    }

    /**
     * Implementation of f(z) = z^2 + c, calculates the iterations needed to escape the radius 2.
     * Returns the number of iterations and if escaped or not.
     * @param   {number}           z Value of z in f(z) = z^2 + c.
     * @param   {number}           c Value of c in f(z) = z^2 + c.
     * @returns {[number,boolean]}   Array with the number of iterations and if escaped.
     */
    this.fc = (z, c) => {
        // Sets iteration to 0
        let i = 0, d;
        do {
            // z^2 + c
            z = {
                x: z.x * z.x - z.y * z.y + c.x,
                y: 2 * z.x * z.y + c.y
            };
            // |z^2 + c|^2
            d = z.x * z.x + z.y * z.y;
        } while (d <= 4 && ++i < maxIteration);
        return [i, d <= 4];
    }

    /**
     * Allocation-free scalar version of fc(z, c).
     * Returns maxIteration when bounded (|z|^2 <= 4), or escape iteration [0, maxIteration - 1].
     */
    this.fcFast = (zx, zy, cx, cy) => {
        let i = 0, zx2 = zx * zx, zy2 = zy * zy;
        do {
            const nx = zx2 - zy2 + cx;
            zy = 2 * zx * zy + cy;
            zx = nx;
            zx2 = zx * zx;
            zy2 = zy * zy;
        } while (zx2 + zy2 <= 4 && ++i < maxIteration);
        return (zx2 + zy2 <= 4) ? maxIteration : i;
    }
}
