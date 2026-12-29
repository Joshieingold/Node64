import { invoke } from "@tauri-apps/api/core";

/**
 * Single entry point for all Rust backend commands. No UI component should
 * call `invoke` directly or construct workspace paths itself.
 */
export const backend = {
    getWorkspaceRoot: () => invoke("get_workspace_root"),
    listDirectory: (path) => invoke("list_directory", { path }),
    readTextFile: (path) => invoke("read_text_file", { path }),
    writeTextFile: (path, contents) =>
        invoke("write_text_file", { path, contents }),
    createDirectory: (destination, name) =>
        invoke("create_directory", { destination, name }),
    createFile: (destination, name, fileType, pgn = "") =>
        invoke("create_file", { destination, name, fileType, pgn }),
    deletePath: (path) => invoke("delete_path", { path }),
    renamePath: (oldPath, newPath) =>
        invoke("rename_path", { oldPath, newPath }),
    loadDocument: (path) => invoke("load_document", { path }),
    loadDatabase: (path) => invoke("load_database", { path }),
    saveDocument: (payload) => invoke("save_document", { payload }),
    combinePgnFiles: (paths, destination, name, deleteSources = false) =>
        invoke("combine_pgn_files", {
            paths,
            destination,
            name,
            deleteSources,
        }),
    decouplePgnFile: (path, destination = null, deleteSource = false) =>
        invoke("decouple_pgn_file", {
            path,
            destination,
            deleteSource,
        }),
};

export function kindFromFileName(fileName) {
    const ext = (fileName.split(".").pop() || "").toLowerCase();
    if (ext === "rpgn" || ext === "dbpgn") return "repertoire";
    return "analysis";
}

export function baseName(path) {
    const normalized = path.replace(/\\/g, "/");
    const file = normalized.slice(normalized.lastIndexOf("/") + 1);
    return file.replace(/\.[^./]+$/, "");
}

export function parentDirectory(path) {
    const normalized = path.replace(/\\/g, "/");
    const idx = normalized.lastIndexOf("/");
    return idx === -1 ? "" : normalized.slice(0, idx);
}
