/**
 * Fixed-point numbers with enough precision for deep zoom: BigInt integers scaled by 2^-BITS.
 *
 * @namespace precise
 */
let precise = new function () {

    const BITS = 440;
    const SCALE_FLOAT = 2 ** BITS;

    /** Maximum supported zoom (a googol). */
    this.MAX_ZOOM = 1e100;

    /** Fixed-point fractional bit count. */
    this.BITS = BITS;

    /**
     * Converts a standard IEEE-754 number to a fixed-point BigInt.
     * @param {number} x Standard number.
     * @returns {bigint} Fixed-point representation.
     */
    this.from = function (x) {
        if (x === 0) return 0n;
        let exponent = Math.floor(Math.log2(Math.abs(x))) - 52;
        let digits = BigInt(Math.round(x / 2 ** exponent));
        let shift = BITS + exponent;
        return shift >= 0 ? digits << BigInt(shift) : digits >> BigInt(-shift);
    };

    /**
     * Converts a fixed-point BigInt back to the closest standard number.
     * @param {bigint} x Fixed-point number.
     * @returns {number} Closest standard number.
     */
    this.toNumber = function (x) {
        return Number(x) / SCALE_FLOAT;
    };

    /**
     * Computes the working bit precision needed for a given zoom level.
     * @param {number} zoom Current zoom factor.
     * @returns {number} Working bit count (clamped to [80, BITS]).
     */
    this.bitsForZoom = function (zoom) {
        let needed = Math.ceil(Math.log2(Math.max(1, zoom || 1))) + 64;
        return Math.min(BITS, Math.max(80, needed));
    };

    /**
     * Computes a reference orbit of f(z) = z^2 + c using dynamic BigInt precision
     * and stores each step as float64 pairs (x, y).
     * @param {Object} z     Starting point ({ x: bigint, y: bigint }).
     * @param {Object} c     Parameter c ({ x: bigint, y: bigint }).
     * @param {number} steps Maximum number of steps.
     * @param {number} [zoom] Optional zoom factor to scale working precision.
     * @returns {Float64Array} Interleaved (x, y) coordinates of the orbit.
     */
    this.orbit = function (z, c, steps, zoom) {
        let workBits = zoom ? this.bitsForZoom(zoom) : BITS;
        let drop = BigInt(BITS - workBits);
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
    };
};
