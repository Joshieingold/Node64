import { useMemo } from "react";
import { Commands } from "./Commands";

/** Maps board callbacks to workbench commands. */
export function useBoardActions(dispatch) {
    return useMemo(
        () => ({
            onSquareClick: (square) =>
                dispatch(Commands.SQUARE_CLICK, { square }),
            onSelectSquare: (square) =>
                dispatch(Commands.SELECT_SQUARE, { square }),
            onMove: (from, to) => dispatch(Commands.MOVE_PIECE, { from, to }),
            onToggleArrow: (from, to, color) =>
                dispatch(Commands.TOGGLE_ARROW, { from, to, color }),
            onClearArrows: () => dispatch(Commands.CLEAR_ARROWS),
            onToggleHighlight: (square, color) =>
                dispatch(Commands.TOGGLE_HIGHLIGHT, { square, color }),
        }),
        [dispatch],
    );
}
