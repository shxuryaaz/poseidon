import { ThreadId, type ProjectMemoryGraph } from "@poseidon/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";
import { render } from "../../test/render";
import { Sidebar, SidebarInset, SidebarProvider, SidebarTrigger } from "~/components/ui/sidebar";
import { ProjectMemoryView } from "./ProjectMemoryView";

const source = { threadId: ThreadId.make("chat-a"), messageId: "turn-4", label: "Choose the font" };
const graph: ProjectMemoryGraph = {
  nodes: [
    { id: "p", kind: "project", label: "Atlas", detail: "", sources: [] },
    { id: "c", kind: "chat", label: "Choose the font", detail: "", sources: [source] },
    {
      id: "d",
      kind: "decision",
      label: "Use Inter",
      detail: "Keep the reading column at 62 characters.",
      sources: [source],
    },
    {
      id: "note:abc",
      kind: "note",
      label: "Keep drafts local",
      detail: "Keep drafts local until I publish.",
      sources: [],
    },
  ],
  edges: [
    { source: "p", target: "c" },
    { source: "c", target: "d" },
    { source: "p", target: "note:abc" },
  ],
};

it("keeps the memory title clear of the window controls as the sidebar opens and closes", async () => {
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  await page.viewport(1100, 700);
  await using _viewport = {
    [Symbol.asyncDispose]: () => page.viewport(viewport.width, viewport.height),
  };
  const container = document.createElement("div");
  container.style.setProperty("--workspace-controls-left", "90px");
  await using screen = await render(
    <SidebarProvider defaultOpen={false}>
      <SidebarTrigger className="fixed top-0 left-(--workspace-controls-left) z-50" />
      <Sidebar collapsible="offcanvas" />
      <SidebarInset>
        <ProjectMemoryView
          graph={graph}
          projectTitle="Atlas"
          onOpenSource={() => {}}
          searchFailure={{ message: "Offline", retry: vi.fn() }}
        />
      </SidebarInset>
    </SidebarProvider>,
    { container, router: false /* Only the workspace shell geometry matters here. */ },
  );
  const trigger = screen.getByRole("button", { name: "Toggle Sidebar", exact: true });
  const header = screen
    .getByRole("heading", { name: "Project memory" })
    .element()
    .closest("header")!;
  const glyph = header.querySelector("svg")!;
  const clearOfToggle = () =>
    expect(glyph.getBoundingClientRect().left).toBeGreaterThan(
      trigger.element().getBoundingClientRect().right,
    );
  clearOfToggle();
  expect(screen.getByRole("alert").element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    header.getBoundingClientRect().bottom,
  );
  await trigger.click();
  await vi.waitFor(() => {
    expect(header.getBoundingClientRect().left).toBeGreaterThan(
      trigger.element().getBoundingClientRect().right,
    );
    expect(glyph.getBoundingClientRect().left - header.getBoundingClientRect().left).toBeLessThan(
      40,
    );
  });
  await trigger.click();
  await vi.waitFor(() => {
    expect(header.getBoundingClientRect().left).toBe(container.getBoundingClientRect().left);
    clearOfToggle();
  });
});

it("opens a memory's source and keeps search, graph and the list connected", async () => {
  const open = vi.fn();
  await using screen = await render(
    <div className="h-96">
      <ProjectMemoryView graph={graph} projectTitle="Atlas" onOpenSource={open} />
    </div>,
    { router: false /* The owner handles navigation when a source is opened. */ },
  );
  const canvas = screen.getByRole("group", { name: "Project knowledge graph" });
  const start = canvas.element().getAttribute("viewBox");
  await screen.getByRole("button", { name: "Zoom in" }).click();
  expect(canvas.element().getAttribute("viewBox")).not.toBe(start);
  await screen.getByRole("button", { name: "Fit graph" }).click();
  expect(canvas.element().getAttribute("viewBox")).toBe(start);
  await screen.getByRole("button", { name: "Decision: Use Inter" }).click();
  const detail = screen.getByRole("complementary", { name: "Memory details" });
  await expect.element(detail.getByRole("heading", { name: "Use Inter" })).toBeVisible();
  await detail.getByRole("button", { name: "Choose the font" }).first().click();
  expect(open).toHaveBeenCalledWith(source);
  await screen.getByRole("button", { name: "List", exact: true }).click();
  await userEvent.type(
    screen.getByRole("searchbox", { name: "Search project memory" }),
    "62 characters",
  );
  await expect.element(screen.getByRole("listitem")).toHaveLength(1);
  await screen.getByRole("listitem").getByRole("button").click();
  await expect.element(detail.getByText("Keep the reading column at 62 characters.")).toBeVisible();
});

it("keeps failed note edits visible and confirms forgetting a note", async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const forget = vi.fn().mockResolvedValue(undefined);
  await using screen = await render(
    <div className="h-96">
      <ProjectMemoryView
        graph={graph}
        projectTitle="Atlas"
        onOpenSource={() => {}}
        onSaveNote={save}
        onForgetNote={forget}
      />
    </div>,
    { router: false /* Notes are edited by the supplied persistence callbacks. */ },
  );
  await screen.getByRole("button", { name: "Note: Keep drafts local" }).click();
  await screen.getByRole("button", { name: "Edit", exact: true }).click();
  const textbox = screen.getByRole("textbox", { name: "Note text" });
  await expect.element(textbox).toHaveValue("Keep drafts local until I publish.");
  await textbox.fill("Ask before publishing.");
  await screen.getByRole("button", { name: "Save note", exact: true }).click();
  await expect.element(screen.getByRole("alert")).toBeVisible();
  await expect.element(textbox).toHaveValue("Ask before publishing.");
  await screen.getByRole("button", { name: "Save note", exact: true }).click();
  expect(save).toHaveBeenCalledWith("Ask before publishing.", "abc");
  await screen.getByRole("button", { name: "Forget", exact: true }).click();
  expect(forget).not.toHaveBeenCalled();
  await screen.getByRole("button", { name: "Forget note", exact: true }).click();
  expect(forget).toHaveBeenCalledWith("abc");
});

it("focuses the first saved note and keeps its original heading available for editing", async () => {
  const save = vi.fn().mockResolvedValue("first");
  await using screen = await render(
    <div className="h-96">
      <ProjectMemoryView
        graph={{ nodes: [], edges: [] }}
        projectTitle="Atlas"
        onOpenSource={() => {}}
        onSaveNote={save}
      />
    </div>,
    { router: false /* The empty project has no source navigation. */ },
  );
  await expect.element(screen.getByText("Your project memory starts here")).toBeVisible();
  await screen.getByRole("button", { name: "Add note" }).click();
  const note = "# Typography\nRemember [[Headings]].";
  await screen.getByRole("textbox", { name: "Note text" }).fill(note);
  await screen.getByRole("button", { name: "Save note" }).click();
  expect(save).toHaveBeenCalledWith(note, undefined);
  await screen.rerender(
    <div className="h-96">
      <ProjectMemoryView
        graph={{
          nodes: [
            { id: "note:first", kind: "note", label: "Typography", detail: note, sources: [] },
          ],
          edges: [],
        }}
        projectTitle="Atlas"
        onOpenSource={() => {}}
        onSaveNote={save}
      />
    </div>,
  );
  const detail = screen.getByRole("complementary", { name: "Memory details" });
  await expect.element(detail.getByRole("heading", { name: "Typography" })).toBeVisible();
  await expect.element(detail.getByText("Remember [[Headings]].", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "Edit", exact: true }).click();
  await expect.element(detail.getByRole("textbox", { name: "Note text" })).toHaveValue(note);
});

it.each([1100, 780, 360])(
  "fits the rendered labels after zoom in a %ipx workspace",
  async (width) => {
    const nodes = [
      graph.nodes[0]!,
      { ...graph.nodes[1]!, label: "WWWWWWWWWWWWWWWWWWWWWWWWW" },
      { ...graph.nodes[2]!, label: "Keep exports at 48 kHz and use Harbor June" },
      { ...graph.nodes[3]!, label: "混音設定と書き出しの仕様をこのプロジェクトで確認します" },
    ];
    await using screen = await render(
      <div style={{ width, height: 650 }}>
        <ProjectMemoryView
          graph={{ ...graph, nodes }}
          projectTitle="Atlas"
          onOpenSource={() => {}}
        />
      </div>,
      { router: false /* Check the real SVG viewport without navigating away. */ },
    );
    // The inspector takes a column on a desktop and a row on a compact screen.
    await screen
      .getByRole("button", { name: "Decision: Keep exports at 48 kHz and use Harbor June" })
      .click();
    const canvas = screen.getByRole("group", { name: "Project knowledge graph" }).element();
    const fitted = canvas.getAttribute("viewBox");
    await screen.getByRole("button", { name: "Zoom in" }).click();
    expect(canvas.getAttribute("viewBox")).not.toBe(fitted);
    await screen.getByRole("button", { name: "Fit graph" }).click();
    expect(canvas.getAttribute("viewBox")).toBe(fitted);
    const viewport = canvas.getBoundingClientRect();
    const labels = canvas.querySelectorAll<SVGTextElement>("[data-memory-node] text");
    expect(labels.length).toBe(nodes.length);
    for (const label of labels) {
      const bounds = label.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.left, label.textContent ?? "").toBeGreaterThanOrEqual(viewport.left + 1);
      expect(bounds.right, label.textContent ?? "").toBeLessThanOrEqual(viewport.right - 1);
      expect(bounds.top).toBeGreaterThanOrEqual(viewport.top);
      expect(bounds.bottom).toBeLessThanOrEqual(viewport.bottom);
    }
  },
);
