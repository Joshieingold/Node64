/**
 * Built-in tactical puzzles. Solutions are UCI moves starting with the side
 * to move; even plies are solved by the user and odd plies are automatic
 * opponent replies.
 */
export const PUZZLE_LIBRARY = [
    {
        id: "back-rank-mate",
        fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
        solution: ["d1d8"],
        themes: ["mateIn1", "oneMove", "backRankMate"],
        rating: 1000,
    },
    {
        id: "NRoFY",
        fen: "6rk/pp3Rpp/2p5/2n1p1Q1/2B1P2P/2q3P1/2P2KP1/8 w - - 0 1",
        solution: ["g5g7", "g8g7", "f7f8", "g7g8", "f8g8"],
        themes: ["endgame", "long", "mateIn3", "sacrifice"],
        rating: 1525,
    },
    {
        id: "U4g1e",
        fen: "r3k1nr/pp3ppp/2np2q1/4p3/4P3/1NPBQN1b/PP3PPP/R4RK1 w kq - 1 1",
        solution: ["f3h4", "g6g4", "e3h3", "g4h3", "g2h3"],
        themes: ["discoveredAttack", "long", "crushing", "middlegame"],
        rating: 1523,
    },
    {
        id: "mJw9f",
        fen: "4rrk1/ppp2ppp/2nb4/2q5/1P6/P3P2P/B2PQPP1/R1B2RK1 b - - 0 1",
        solution: ["c5e5", "g2g3", "e5a1"],
        themes: ["middlegame", "short", "advantage"],
        rating: 1511,
    },
    {
        id: "psNSy",
        fen: "8/8/P2k4/2Np2pp/1K2n3/7P/6P1/8 b - - 0 1",
        solution: ["e4c5", "a6a7", "c5a6", "b4c3", "a6c7"],
        themes: ["endgame", "crushing", "long", "knightEndgame", "defensiveMove"],
        rating: 1410,
    },
    {
        id: "4zvgi",
        fen: "rnbqk2r/p1pp2pp/1p2p3/5p2/3PnB2/P2BPN2/2PQ1PPP/R3K2R w KQkq - 1 1",
        solution: ["d3e4", "f5e4", "f4g5"],
        themes: ["short", "advantage", "middlegame"],
        rating: 1483,
    },
    {
        id: "9IGV8",
        fen: "rn1qkb1r/1p3pp1/p4n1p/1NB1N3/2BPP3/1P6/P1P3PP/R2b1RK1 w kq - 0 1",
        solution: ["c4f7"],
        themes: ["middlegame", "oneMove", "mateIn1", "attackingF2F7"],
        rating: 1363,
    },
    {
        id: "XIJH0",
        fen: "8/p7/1p5p/1Pp1kp2/P1P4P/4PK2/8/8 b - - 0 1",
        solution: ["h6h5", "f3f2", "e5e4", "f2e2", "f5f4", "e3f4", "e4f4"],
        themes: ["veryLong", "endgame", "zugzwang", "crushing", "quietMove", "pawnEndgame"],
        rating: 1472,
    },
    {
        id: "8pizB",
        fen: "5k2/6p1/1p1p3p/1P1P1K1P/2P5/8/8/8 w - - 1 1",
        solution: ["f5e6", "f8e8", "e6d6"],
        themes: ["endgame", "short", "pawnEndgame", "crushing"],
        rating: 1483,
    },
    {
        id: "gDTYe",
        fen: "5r1k/5pb1/pq3Np1/4R2p/8/3P1Q1P/5PP1/6K1 w - - 1 1",
        solution: ["e5h5", "g6h5", "f3h5", "g7h6", "h5h6"],
        themes: ["exposedKing", "endgame", "long", "mateIn3", "sacrifice"],
        rating: 1502,
    },
    {
        id: "MSBEB",
        fen: "r3k2r/5Np1/4p3/1nqp1P2/1p4PP/3Q4/PpP4R/1K1R4 w kq - 0 1",
        solution: ["d3b5", "c5b5", "f7d6", "e8f8", "d6b5"],
        themes: ["exposedKing", "middlegame", "crushing", "attraction", "fork", "long", "sacrifice"],
        rating: 1391,
    },
    {
        id: "lwdXE",
        fen: "8/8/8/3R2pp/2pB1p1k/2Pb1P1P/2r3PK/8 b - - 0 1",
        solution: ["d3f1", "h2g1", "f1g2"],
        themes: ["crushing", "short", "endgame"],
        rating: 1547,
    },
    {
        id: "2X1zD",
        fen: "2k3rr/p1p5/1p2p3/3p4/1P1PqP2/2P3RP/P5QP/6RK b - - 1 1",
        solution: ["g8g3", "g2e4", "g3g1", "h1g1", "d5e4"],
        themes: ["endgame", "crushing", "kingsideAttack", "pin", "intermezzo", "long"],
        rating: 1548,
    },
    {
        id: "fhmX9",
        fen: "8/5B2/3P3k/8/6Rp/7P/2rn2PK/8 b - - 0 1",
        solution: ["d2f3", "h2h1", "c2c1"],
        themes: ["short", "pin", "endgame", "mateIn2"],
        rating: 1494,
    },
    {
        id: "yq532",
        fen: "rnbq1rk1/pp2bpp1/3p1n1p/2pNp3/2B1P2B/3P1N2/PPP2PPP/R2QK2R b KQ - 1 1",
        solution: ["f6d5", "c4d5", "e7h4"],
        themes: ["short", "crushing", "discoveredAttack", "opening"],
        rating: 1511,
    },
    {
        id: "C6qCL",
        fen: "rnbq1rk1/pp3pb1/2p1p1p1/3p2p1/3PN3/3BB2Q/PPP2PPP/R3K2R w KQ - 0 1",
        solution: ["e4g5", "d8g5", "e3g5"],
        themes: ["short", "crushing", "middlegame"],
        rating: 1506,
    },
    {
        id: "nQNNR",
        fen: "8/p5pp/1p3k2/1P1p1P2/3PpKP1/2q1P2P/4Q3/8 b - - 1 1",
        solution: ["c3c7"],
        themes: ["oneMove", "mateIn1", "endgame", "queenEndgame"],
        rating: 1533,
    },
    {
        id: "r87ia",
        fen: "5rk1/pp3pp1/5n1p/3p4/3P4/2rQ1PP1/PqB2P2/2R1R1K1 w - - 1 1",
        solution: ["d3c3", "b2c3", "c2h7", "f6h7", "c1c3"],
        themes: ["clearance", "middlegame", "advantage", "long", "sacrifice", "discoveredAttack"],
        rating: 1501,
    },
    {
        id: "AVkaA",
        fen: "3R4/6pk/2p1q1p1/1pP2p2/1PnQpB2/r3P2P/5PP1/6K1 b - - 1 1",
        solution: ["a3d3", "d4d3", "e4d3"],
        themes: ["short", "crushing", "endgame"],
        rating: 1498,
    },
    {
        id: "LwPgS",
        fen: "6k1/1pQ2q1p/pP4p1/2pPp3/4P1n1/6NP/1PP3P1/6K1 b - - 0 1",
        solution: ["f7f2", "g1h1", "f2e1", "g3f1", "e1f1"],
        themes: ["endgame", "fork", "long", "mateIn3"],
        rating: 1490,
    },
];

export const PUZZLE_THEME_LABELS = {
    advantage: "Advantage",
    attackingF2F7: "Attack on f7",
    attraction: "Attraction",
    backRankMate: "Back-rank mate",
    clearance: "Clearance",
    crushing: "Winning move",
    defensiveMove: "Defense",
    discoveredAttack: "Discovered attack",
    endgame: "Endgame",
    exposedKing: "Exposed king",
    fork: "Fork",
    intermezzo: "In-between move",
    kingsideAttack: "Kingside attack",
    knightEndgame: "Knight endgame",
    long: "Long line",
    mateIn1: "Mate in 1",
    mateIn2: "Mate in 2",
    mateIn3: "Mate in 3",
    mateIn4: "Mate in 4",
    middlegame: "Middlegame",
    oneMove: "One move",
    opening: "Opening",
    pawnEndgame: "Pawn endgame",
    pin: "Pin",
    queenEndgame: "Queen endgame",
    quietMove: "Quiet move",
    sacrifice: "Sacrifice",
    short: "Short line",
    veryLong: "Very long line",
    zugzwang: "Zugzwang",
};

export function puzzleThemeLabel(theme) {
    if (PUZZLE_THEME_LABELS[theme]) return PUZZLE_THEME_LABELS[theme];
    return String(theme ?? "")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/[_-]+/g, " ")
        .replace(/^./, (char) => char.toUpperCase());
}

export function puzzleTitle(puzzle) {
    const themes = puzzle?.themes ?? [];
    if (themes.includes("mateIn1")) return "Mate in one";
    if (themes.includes("mateIn2")) return "Mate in two";
    if (themes.includes("mateIn3")) return "Mate in three";
    if (themes.includes("mateIn4")) return "Mate in four";
    if (themes.includes("fork")) return "Fork tactic";
    if (themes.includes("pin")) return "Pin tactic";
    if (themes.includes("discoveredAttack")) return "Discovered attack";
    if (themes.includes("sacrifice")) return "Sacrifice";
    if (themes.includes("backRankMate")) return "Back-rank mate";
    if (themes.includes("endgame")) return "Endgame tactic";
    if (themes.includes("middlegame")) return "Middlegame tactic";
    if (themes.includes("opening")) return "Opening tactic";
    return "Find the best move";
}
