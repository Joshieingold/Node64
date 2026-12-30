import "./PlayerShowcase.css";
export default function PlayerShowcase({ name = "", elo = "", color }) {
    const fallbackName = color === "black" ? "Black" : "White";
    const cleanName = String(name ?? "").trim();
    const cleanElo = String(elo ?? "").trim();
    const displayName = cleanName || fallbackName;
    const displayElo =
        !cleanElo || cleanElo === "?" || cleanElo === "??"
            ? "Unrated"
            : cleanElo;
    return (
        <div className="player-showcase">
            <p className="name-text">{displayName}</p>
            <div className="bottom-showcase">
                <p>
                    {displayElo === "Unrated"
                        ? "Unrated"
                        : `Elo: ${displayElo}`}
                </p>
                <div className={`color-circle ${color}`}></div>
            </div>
        </div>
    );
}
