# Node64

Node64 is an open-source, offline-first chess database and analysis desktop app built with Tauri, React, and Rust.

## Features

- **Chess analysis board** with full legal-move logic, move navigation, variations, arrows, and a material dock showing the piece difference and score
- **Branching repertoires** with a visual tree, transposition detection, and variation management
- **Training mode** for drilling repertoire lines, with hints, line shuffling, auto-advance, blindfold mode, typed move entry, animated opponent moves, and progress statistics
- **Multiple workspace tabs** for working with several games and openings side by side
- **PGN support** including multi-game PGN files with per-game navigation
- **Player statistics** with win/loss records, openings played, head-to-head results, and clickable game lists; add other analysis PGN files to the current stats view
- **Persistent chess databases** with SQLite-backed game storage, PGN import, and a Lichess-style explorer in analysis and repertoire views showing position presence, next-move statistics, clickable source games, and searchable player statistics
- **Customizable boards** with resizable board size, piece themes, color presets, and custom square colors
- **Stockfish integration** for engine analysis
- **Workspace explorer** for managing files and folders inside your Node64 workspace, with drag-and-drop moving and copy or destructive combine and decouple actions for PGN files

## Tech stack

- [Tauri 2](https://tauri.app/) for the desktop shell and filesystem access
- [React 19](https://react.dev/) + [Vite](https://vite.dev/) for the interface
- [chess.js](https://github.com/jhlywa/chess.js) for chess rules
- Rust for PGN parsing, file management, and backend commands

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) (with npm)
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your operating system

### Run in development

```bash
npm install
npm run tauri dev
```

To run only the frontend in a browser (filesystem features require the Tauri shell):

```bash
npm run dev
```

### Build

```bash
npm run build        # build the frontend bundle
npm run tauri build  # build the desktop application
```

### Tests

```bash
cargo test --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path node64-db/Cargo.toml
```

## Workspace

Node64 stores and browses your documents in a local workspace folder. By default this is:

```text
~/Documents/Node64
```

You can point Node64 at a different folder by setting the `NODE64_WORKSPACE` environment variable before launching the app.

Supported document types:

- `.pgn` — analysis games and multi-game PGN files
- `.rpgn` — branching repertoires
- `.dbpgn` — chess databases

## Usage

- **Explorer**: create, open, rename, and delete files and folders in your workspace. Drag files onto folders or the workspace root to move them. `Ctrl`/`Cmd`-click or select a folder to combine PGNs, or right-click a multi-game PGN to decouple it; decoupled files are named from the players in each game. Both actions offer a copy option and a destructive option guarded by a warning modal.
- **Analysis tabs**: open PGN files, step through games, add moves and variations, and draw arrows on the board. The **Player Stats** tab aggregates player records, opponents, openings, and games; use **Add files** or **Browse any PGN…** to include other analysis files in the current stats view.
- **Repertoire tabs**: build and review opening trees with transpositions.
- **Training tabs**: train a repertoire or PGN line from the current position; adjust training options in the sidebar. Blindfold mode hides the pieces, Type moves lets you enter moves as SAN or coordinates (for example `Nf3` or `g1f3`), and computer replies are animated.
- **Board settings**: open Settings from the activity bar, the File menu, or `Ctrl+,` to change piece themes, board colors, and board size. You can also drag the bottom-right corner of any board to resize it; the size is shared across all tabs and remembered between sessions.

### Keyboard shortcuts

| Shortcut       | Action               |
| -------------- | -------------------- |
| `Ctrl+P`       | Quick Open           |
| `Ctrl+S`       | Save                 |
| `Ctrl+W`       | Close tab            |
| `Ctrl+B`       | Toggle sidebar       |
| `Ctrl+J`       | Toggle output panel  |
| `Ctrl+,`       | Open board settings  |
| `Ctrl+Z`       | Undo move            |
| `←` / `→`      | Previous / next move |
| `↑` / `↓`      | Cycle variations     |
| `Home` / `End` | Start / end of game  |
| `F`            | Flip board           |

## Project structure

```text
src/
  Components/      Chess board layers, explorer, notation, engine widgets, settings
  Documents/       Chess data, PGN documents, repertoire trainer
  Pages/           Analysis, repertoire, and training pages
  ReusableComponents/  Shared UI such as modals, tab panels, save dialog
  Shell/           Desktop shell: title bar, tabs, sidebar, panels
  Workbench/       Application state, commands, controllers, backend bridge
src-tauri/
  src/pgn.rs       PGN parsing and serialization
  src/workspace.rs Filesystem and document commands
  src/database.rs  Tauri wrappers for the database crate commands
node64-db/
  src/             SQLite database schema, PGN import, search, and explorer
public/
  pieces/          Piece SVG themes
```

## Status

Node64 is under active development. Database features are still being expanded.
