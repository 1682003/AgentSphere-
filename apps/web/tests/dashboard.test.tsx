import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import Dashboard from "../app/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockApi() {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL) => ({
    ok: true,
    status: 200,
    json: async () => ({
      success: true,
      data: [],
    }),
  }));

  vi.stubGlobal("fetch", fetchMock);

  return fetchMock;
}

describe("AgentSphere Dashboard", () => {
  it("renders the dashboard navigation", async () => {
    mockApi();

    render(<Dashboard />);

    expect(screen.getByText("Overview")).toBeInTheDocument();
    expect(screen.getAllByText("AI Agents")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Workflows")[0]).toBeInTheDocument();
  });

  it("loads workspace resources from the API", async () => {
    const fetchMock = mockApi();

    render(<Dashboard />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    const requestedUrls = fetchMock.mock.calls.map(
      ([url]) => String(url)
    );

    expect(requestedUrls.some((url) => url.includes("/agents"))).toBe(true);
    expect(requestedUrls.some((url) => url.includes("/workflows"))).toBe(true);
    expect(requestedUrls.some((url) => url.includes("/tools"))).toBe(true);
    expect(requestedUrls.some((url) => url.includes("/knowledge"))).toBe(true);
    expect(requestedUrls.some((url) => url.includes("/executions"))).toBe(true);
  });

  it("shows an offline state when the API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_input: RequestInfo | URL) => {
        throw new Error("Network unavailable");
      })
    );

    render(<Dashboard />);

    await waitFor(() => {
      expect(screen.getByText(/Network unavailable/i)).toBeInTheDocument();
    });
  });
});


