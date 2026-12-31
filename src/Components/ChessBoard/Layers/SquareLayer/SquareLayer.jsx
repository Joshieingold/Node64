import { transformXY } from "../LayerFunctions";
import "./SquareLayer.css";
export default function SquareLayer({
    flipped,
    lightSquareSvg = "",
    darkSquareSvg = "",
}) {
    const squares = [];
    for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
            const square = "abcdefgh"[x] + (8 - y);
            const t = transformXY(x, y, flipped);
            const isLight = (x + y) % 2 === 0;
            const svg = isLight ? lightSquareSvg : darkSquareSvg;
            const style = {
                left: `${t.x * 12.5}%`,
                top: `${t.y * 12.5}%`,
            };
            if (svg) {
                style.backgroundImage = `url("${svg}")`;
                style.backgroundSize = "100% 100%";
                style.backgroundRepeat = "no-repeat";
                style.backgroundPosition = "center";
            }
            squares.push(
                <div
                    key={square}
                    className={`square ${isLight ? "light" : "dark"}`}
                    style={style}
                />,
            );
        }
    }
    return <div className="square-layer">{squares}</div>;
}
