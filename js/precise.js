/**
 * Numbers with enough digits for a deep zoom: whole numbers (BigInt), counted in units of 2^-BITS.
 *
 * @namespace precise
 */
const precise = new function () {

    const BITS = 440;

    /** The zoom stops here: a googol. */
    this.MAX_ZOOM = 1e100;

    /**
     * @param {number} x Ordinary number.
     * @returns {bigint} The same number, precise.
     */
    this.from = (x) => {
        if (x === 0) return 0n;
        const exponent = Math.floor(Math.log2(Math.abs(x))) - 52;
        const digits = BigInt(Math.round(x / 2 ** exponent));
        const shift = BITS + exponent;
        return shift >= 0 ? digits << BigInt(shift) : digits >> BigInt(-shift);
    }

    /**
     * @param {bigint} x Precise number.
     * @returns {number} The closest ordinary number.
     */
    this.toNumber = (x) => Number(x) / 2 ** BITS;

    /**
     * Every step of f(z) = z^2 + c, computed with all the digits and stored as ordinary numbers.
     * It goes on until z is far away, so that the points nearby have already escaped.
     * @returns {Float64Array} x and y of each step, one after the other.
     */
    this.orbit = (z, c, steps) => {
        const shift = BigInt(BITS);
        const orbit = new Float64Array(2 * (steps + 2));
        let { x, y } = z;

        for (let i = 0; i < orbit.length; i += 2) {
            const a = orbit[i] = this.toNumber(x);
            const b = orbit[i + 1] = this.toNumber(y);
            if (a * a + b * b > 1e6) return orbit.slice(0, i + 2);

            [x, y] = [((x * x - y * y) >> shift) + c.x, ((x * y) >> (shift - 1n)) + c.y];
        }
        return orbit;
    }
}
