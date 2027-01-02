import { Commands } from "../Commands";
import {
    createBoardView,
    createEngineView,
    createStoryBoardView,
} from "./views";
import { DocumentController } from "./DocumentController";

export class TrainingController extends DocumentController {
    constructor(options) {
        super({ ...options, type: "training", title: options.title ?? "Training" });
        this.colorChoice = this.document.userColor ?? "w";
        this.flipped = this.colorChoice === "b";
    }

    getView() {
        const trainer = this.document;
        const puzzleMode = trainer.mode === "puzzle";
        const puzzleColor = trainer.userColor === "b" ? "b" : "w";
        const boardOptions = {
            orientation: puzzleMode
                ? puzzleColor
                : this.colorChoice === "b"
                  ? "b"
                  : "w",
            flipped: puzzleMode ? puzzleColor === "b" : this.flipped,
            animation: (() => {
                const animation =
                    trainer.computerAnimation ??
                    trainer.chessData?.animation ??
                    null;
                return animation
                    ? {
                          id: animation.id,
                          moves: animation.moves.map((move) => ({
                              ...move,
                          })),
                      }
                    : null;
            })(),
        };
        const board =
            trainer.mode === "blindfold-story"
                ? createStoryBoardView(trainer, {
                      ...boardOptions,
                      animation: null,
                  })
                : createBoardView(trainer, boardOptions);
        return {
            id: this.id,
            type: "training",
            title: this.title,
            path: "",
            dirty: false,
            board,
            engine: trainer.stockfishData
                ? createEngineView(trainer.stockfishData)
                : null,
            training: {
                status: trainer.status,
                stats: { ...trainer.stats },
                userColor: trainer.userColor,
                colorChoice: this.colorChoice,
                sourceTitle: trainer.sourceTitle ?? "",
                currentLineNumber: Math.min(
                    (trainer.currentLineIndex ?? 0) + 1,
                    trainer.stats?.totalLines ?? 0,
                ),
                totalLines: trainer.stats?.totalLines ?? 0,
                lineLength: trainer.currentLine?.length ?? 0,
                lineMoveIndex: trainer.lineMoveIndex ?? 0,
                hint: trainer.hint ? { ...trainer.hint } : null,
                typedMoveError: trainer.typedMoveError ?? null,
                autoAdvance: trainer.autoAdvance,
                shuffleLines: trainer.shuffle,
                transpositions: !!trainer.transpositions,
                canOpenBranch: !!trainer.currentLine,
                moveAnnouncement: trainer.moveAnnouncement
                    ? { ...trainer.moveAnnouncement }
                    : null,
                mode: trainer.mode ?? "repertoire",
                story:
                    trainer.mode === "blindfold-story"
                        ? trainer.getStoryView()
                        : null,
                puzzle:
                    trainer.mode === "puzzle"
                        ? trainer.getPuzzleView()
                        : null,
                drill:
                    trainer.mode === "square-drill"
                        ? {
                              status: trainer.status,
                              score: trainer.score,
                              hits: trainer.hits,
                              misses: trainer.misses,
                              target: trainer.target,
                              timeLeft: trainer.timeLeft,
                              duration: trainer.duration,
                              durations: [...trainer.durations],
                              best: trainer.bestScore,
                              highScores: { ...trainer.highScores },
                              feedback: trainer.feedback
                                  ? { ...trainer.feedback }
                                  : null,
                              newBest: trainer.newBest,
                          }
                        : null,
                play:
                    trainer.mode === "engine-play"
                        ? {
                              status: trainer.status,
                              resultText: trainer.resultText,
                              engineThinking: trainer.engineThinking,
                              engineStatus: trainer.engineStatus,
                              engineError: trainer.engineError,
                              lineActive: trainer.lineActive,
                              linePly: trainer.linePly,
                              lineLength: trainer.lineMoves.length,
                              lineLabel: trainer.lineLabel,
                              startFen: trainer.startFen,
                              sourceTitle: trainer.sourceTitle,
                              userColor: trainer.userColor,
                              book: trainer.book
                                  ? {
                                        kind: trainer.book.kind,
                                        databaseName:
                                            trainer.book.databaseName,
                                        player: trainer.book.player,
                                        maxPlies: trainer.book.maxPlies,
                                    }
                                  : null,
                              bookActive: !!trainer.bookActive,
                              bookPlies: trainer.bookPlies ?? 0,
                              bookHits: trainer.bookHits ?? 0,
                              bookLastGames: trainer.bookLastGames ?? 0,
                          }
                        : null,
            },
        };
    }

    dispatch(type, payload = {}) {
        switch (type) {
            case Commands.TRAIN_SET_COLOR: {
                const color = ["w", "b", "both"].includes(payload.color)
                    ? payload.color
                    : "w";
                this.colorChoice = color;
                this.flipped = color === "b";
                this.document.userColor = color;
                this.document.startSession();
                break;
            }
            case Commands.TRAIN_RESTART:
                if (this.document.mode === "square-drill") {
                    this.document.startDrill?.();
                    break;
                }
                if (this.document.mode === "engine-play") {
                    this.colorChoice = this.document.userColor;
                    this.flipped = this.colorChoice === "b";
                    this.document.startSession();
                    break;
                }
                if (this.document.mode === "blindfold-story") {
                    this.document.startSession();
                    break;
                }
                if (this.document.mode === "puzzle") {
                    this.document.startSession();
                    break;
                }
                this.document.userColor = this.colorChoice;
                this.document.startSession();
                break;
            case Commands.TRAIN_PLAY_SET_COLOR: {
                const color = ["w", "b"].includes(payload.color)
                    ? payload.color
                    : "w";
                this.colorChoice = color;
                this.flipped = color === "b";
                this.document.setUserColor?.(color);
                break;
            }
            case Commands.TRAIN_DRILL_START:
                this.document.startDrill?.();
                break;
            case Commands.TRAIN_DRILL_RESET:
                this.document.resetDrill?.();
                break;
            case Commands.TRAIN_DRILL_SET_DURATION:
                this.document.setDuration?.(payload.duration);
                break;
            case Commands.TRAIN_RESTART_LINE:
                this.document.restartLine();
                break;
            case Commands.TRAIN_HINT:
                this.document.requestHint();
                break;
            case Commands.TRAIN_SKIP_LINE:
                this.document.skipLine();
                break;
            case Commands.TRAIN_NEXT_LINE:
                this.document.nextLine();
                break;
            case Commands.TRAIN_SET_AUTO_ADVANCE:
                this.document.setAutoAdvance(payload.enabled);
                break;
            case Commands.TRAIN_SET_SHUFFLE:
                this.document.setShuffle(payload.enabled);
                break;
            case Commands.TRAIN_SET_TRANSPOSITIONS:
                this.document.setTranspositions(payload.enabled);
                break;
            case Commands.TRAIN_TYPED_MOVE:
                this.document.submitTypedMove?.(payload.move);
                break;
            case Commands.TRAIN_STORY_SET_TEXT:
                this.document.setShowMoveText?.(payload.enabled);
                break;
            case Commands.TRAIN_STORY_SET_VOICE:
                this.document.setVoiceMoves?.(payload.enabled);
                break;
            case Commands.TRAIN_STORY_SET_BOARD:
                this.document.setRevealBoard?.(payload.enabled);
                break;
            case Commands.TRAIN_STORY_SET_DIFFICULTY:
                this.document.setDifficulty?.(payload.difficulty);
                break;
            case Commands.TRAIN_STORY_SUBMIT:
                this.document.submitAnswer?.();
                break;
            case Commands.TRAIN_STORY_CLEAR:
                this.document.clearSelection?.();
                break;
            case Commands.TRAIN_STORY_CONTINUE:
                this.document.continueStory?.();
                break;
            case Commands.TRAIN_STORY_PLAY_PAUSE:
                this.document.setPlaying?.(
                    payload.playing === undefined
                        ? !this.document.playing
                        : payload.playing,
                );
                break;
            case Commands.TRAIN_STORY_STEP:
                this.document.stepStory?.();
                break;
            case Commands.TRAIN_STORY_REPLAY:
                this.document.replayLastMove?.();
                break;
            case Commands.TRAIN_PUZZLE_NEXT:
                this.document.nextPuzzle?.();
                break;
            case Commands.TRAIN_PUZZLE_PREVIOUS:
                this.document.previousPuzzle?.();
                break;
            case Commands.TRAIN_PUZZLE_RESTART:
                this.document.restartPuzzle?.();
                break;
            case Commands.TRAIN_PUZZLE_SOLUTION:
                this.document.showSolution?.();
                break;
            case Commands.TRAIN_PUZZLE_SET_AUTO_ADVANCE:
                this.document.setAutoAdvance?.(payload.enabled);
                this.emit();
                break;
            case Commands.TRAIN_OPEN_BRANCH:
                this.onIntent?.(Commands.TRAIN_OPEN_BRANCH, {
                    trainer: this.document,
                    answerNode: this.document.answerNode ?? null,
                    sourceController: this,
                });
                break;
            case Commands.FLIP_BOARD:
                this.flipped = !this.flipped;
                this.emit();
                break;
            case Commands.SELECT_SQUARE:
                this.document.selectSquare(payload.square);
                break;
            case Commands.SQUARE_CLICK:
                this.document.handleSquareClick(payload.square);
                break;
            case Commands.MOVE_PIECE:
                this.document.movePiece(
                    payload.from,
                    payload.to,
                    payload.promotion,
                );
                break;
            case Commands.NAV_UNDO:
                // Undo is not part of a training session.
                break;
            case Commands.ENGINE_TOGGLE:
            case Commands.ENGINE_RESTART:
                super.dispatch(type, payload);
                break;
            default:
                break;
        }
    }
}
