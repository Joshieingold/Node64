/** Material difference helpers shared by every board view. */

export const PIECE_VALUES = {
    p: 1,
    n: 3,
    b: 3,
    r: 5,
    q: 9,
    k: 0,
};

const PIECE_ORDER = ["q", "r", "b", "n", "p"];

export function computeMaterial(squares = []) {
    const counts = {
        w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
        b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    };

    for (const square of squares) {
        if (!square) continue;
        const { color, type } = square;
        if (counts[color] && counts[color][type] !== undefined) {
            counts[color][type]++;
        }
    }

    const white = [];
    const black = [];
    let score = 0;

    for (const type of PIECE_ORDER) {
        const difference = counts.w[type] - counts.b[type];
        score += difference * PIECE_VALUES[type];
        if (difference > 0) {
            for (let i = 0; i < difference; i++) white.push({ color: "w", type });
        } else if (difference < 0) {
            for (let i = 0; i < -difference; i++) {
                black.push({ color: "b", type });
            }
        }
    }

    return { white, black, score };
}
