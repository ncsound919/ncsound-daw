import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./App", () => ({
  default: () => <div data-testid="app-under-test">APP</div>,
}));

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("main", () => {
  it("mounts the app into #root and reports unhandled rejections", async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await act(async () => {
      await import("./main");
    });

    const root = document.getElementById("root");
    expect(root?.querySelector('[data-testid="app-under-test"]')).not.toBeNull();

    // The bootstrap installs a global unhandledrejection reporter; the event
    // must reach console.error rather than disappearing. jsdom has no
    // PromiseRejectionEvent, so dispatch a plain event carrying the reason.
    const rejection = new Event("unhandledrejection");
    Object.defineProperty(rejection, "reason", { value: "boom" });
    window.dispatchEvent(rejection);
    expect(error).toHaveBeenCalledWith("Unhandled promise rejection:", "boom");
  });
});
