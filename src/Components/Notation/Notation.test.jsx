import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Notation from "./Notation";

function notation() {
    return {
        rows: [
            {
                number: 1,
                white: { id: "n-1", san: "e4", active: false, variations: [] },
                black: { id: "n-2", san: "e5", active: true, variations: [] },
            },
        ],
        currentNodeId: "n-2",
    };
}

describe("Notation auto-scroll", () => {
    it("scrolls the container so the active move stays in view", () => {
        const spy = vi
            .spyOn(HTMLElement.prototype, "getBoundingClientRect")
            .mockImplementation(function () {
                if (this.classList.contains("notation")) {
                    return {
                        top: 100,
                        bottom: 300,
                        left: 0,
                        right: 400,
                        width: 400,
                        height: 200,
                    };
                }
                if (this.classList.contains("notation-move")) {
                    const active = this.classList.contains("active");
                    return {
                        top: active ? 320 : 110,
                        bottom: active ? 340 : 130,
                        left: 0,
                        right: 100,
                        width: 100,
                        height: 20,
                    };
                }
                return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 };
            });

        const { container } = render(
            <Notation notation={notation()} onSelectNode={() => {}} />,
        );
        const scroller = container.querySelector(".notation");
        expect(scroller.scrollTop).toBeGreaterThan(0);
        expect(
            container.querySelectorAll(".notation-move.active"),
        ).toHaveLength(1);
        spy.mockRestore();
    });
});
