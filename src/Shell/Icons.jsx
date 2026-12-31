const PATHS = {
    files: "M3 1.5h6l3 3v10H3v-13zm6 0v3h3M5 7h6v1H5zm0 2.5h6v1H5zm0 2.5h4v1H5z",
    search:
        "M7 2a5 5 0 1 0 0 10A5 5 0 0 0 7 2zM10.6 10.6L14 14",
    editors:
        "M2 2.5h12v11H2v-11zm1 1v9h4.5v-9H3zm5.5 0v9H13v-9H8.5z",
    terminal: "M2 3h12v10H2V3zm1.5 1.5v7h9v-7h-9zM5 6l2 2-2 2m3.5 0h3",
    settings:
        "M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm0 1.5a1 1 0 1 1 0 2 1 1 0 0 1 0-2zM7 1.5h2l.3 1.7 1.4.6 1.5-.9 1.4 1.4-.9 1.5.6 1.4 1.7.3v2l-1.7.3-.6 1.4.9 1.5-1.4 1.4-1.5-.9-1.4.6-.3 1.7H7l-.3-1.7-1.4-.6-1.5.9-1.4-1.4.9-1.5-.6-1.4L1 8.7v-2l1.7-.3.6-1.4-.9-1.5 1.4-1.4 1.5.9 1.4-.6.3-1.7z",
    chevronDown: "M4 6l4 4 4-4",
    chevronRight: "M6 4l4 4-4 4",
    close: "M4 4l8 8M12 4l-8 8",
    play: "M4.5 2.8v10.4L13 8z",
    copy: "M5.5 5.5h7v8h-7zM3.5 10.5h-1v-8h7v1",
    paste: "M5.5 2.5h5v2h-5zM4 3.5h-1v10h10v-10h-1M5.5 8h5M5.5 10.5h3.5",
    fen: "M3 3h10v10H3zM5 6h6M5 8h4M5 10h5",
    plus: "M8 3v10M3 8h10",
    refresh: "M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 3v2.5H10",
    gear: "M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    database:
        "M3 3.5h10v9H3v-9zm0 3h10M3 9.5h10M6.5 2v12M9.5 2v12",
};

export default function Icon({ name, size = 16, className = "" }) {
    const path = PATHS[name];
    if (!path) return null;
    return (
        <svg
            className={`codicon ${className}`}
            width={size}
            height={size}
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth={name === "settings" || name === "files" ? 1.2 : 1.35}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            <path d={path} />
        </svg>
    );
}
