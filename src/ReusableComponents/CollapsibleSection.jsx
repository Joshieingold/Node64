import { useId, useState } from "react";
import "./CollapsibleSection.css";

/**
 * Section wrapper with a show/hide header. Used for long option lists so
 * panels stay compact while every control remains one click away.
 */
export default function CollapsibleSection({
    title,
    defaultOpen = true,
    className = "",
    bodyClassName = "",
    actions = null,
    headingLevel = "h3",
    children,
}) {
    const [open, setOpen] = useState(defaultOpen);
    const bodyId = useId();
    const Heading = headingLevel;

    return (
        <section
            className={`collapsible-section ${open ? "open" : ""} ${className}`}
        >
            <div className="collapsible-section-header">
                <Heading className="collapsible-section-heading">
                    <button
                        type="button"
                        className="collapsible-section-toggle"
                        aria-expanded={open}
                        aria-controls={bodyId}
                        onClick={() => setOpen((value) => !value)}
                    >
                        <span
                            className="collapsible-section-chevron"
                            aria-hidden="true"
                        >
                            {open ? "▾" : "▸"}
                        </span>
                        <span>{title}</span>
                    </button>
                </Heading>
                {actions && (
                    <div className="collapsible-section-actions">{actions}</div>
                )}
            </div>
            {open && (
                <div
                    id={bodyId}
                    className={`collapsible-section-body ${bodyClassName}`}
                >
                    {children}
                </div>
            )}
        </section>
    );
}
