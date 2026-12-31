import { CLASSIFICATION_META } from "../../Engine/analysis";

export const ANNOTATION_SYMBOLS = {
    brilliant: "!!",
    best: "★",
    excellent: "!",
    good: "✓",
    inaccuracy: "?!",
    miss: "?",
    mistake: "?",
    blunder: "??",
};

export function classificationLabel(classification) {
    return CLASSIFICATION_META[classification]?.label ?? classification ?? "";
}

export function formatUserAnnotationTags(annotation, classification) {
    const parts = [];
    if (classification) {
        parts.push(`[%user_class ${classification}]`);
    }
    const text = String(annotation ?? "").trim();
    if (text) {
        parts.push(`[%user_annotation ${encodeURIComponent(text)}]`);
    }
    return parts.join(" ");
}

export function parseUserAnnotationComment(comment) {
    const text = String(comment ?? "");
    if (!text) return null;
    const classMatch = text.match(/\[%user_class\s+([^\]]+)\]/i);
    let classification = null;
    if (classMatch) {
        const candidate = classMatch[1].trim().toLowerCase();
        if (CLASSIFICATION_META[candidate]) classification = candidate;
    }
    const annotationMatch = text.match(/\[%user_annotation\s+([^\]]*)\]/i);
    let annotation = "";
    if (annotationMatch) {
        const raw = annotationMatch[1].trim();
        try {
            annotation = decodeURIComponent(raw);
        } catch {
            annotation = raw;
        }
    }
    if (!classification && !annotation) return null;
    return { classification, annotation };
}
