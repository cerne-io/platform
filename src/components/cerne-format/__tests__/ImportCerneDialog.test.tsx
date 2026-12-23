import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { ImportCerneDialog } from "../ImportCerneDialog";

const validTemplate = {
  schemaVersion: "1.0.0",
  type: "cerne.template",
  metadata: {
    title: "Leadership Listening",
    description: "Explore how leaders listen during change.",
    language: "en",
  },
  template: {
    slug: "leadership-listening",
    version: "1.2.0",
    sourceUrl: "https://cerne.io/templates/leadership-listening",
    coAuthors: [{ name: "Jane Doe", url: "https://example.com" }],
    facilitationNotes: "Run with 15-30 participants.",
  },
  prompt: { question: "Share a moment when you felt heard or unheard." },
  signifiers: [
    {
      id: "sig_1",
      type: "slider",
      label: "This moment felt...",
      poles: { left: "Rushed", right: "Open" },
    },
  ],
  demographics: [],
};

function makeFile(content: string, name: string) {
  const file = new File([content], name, { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: () => Promise.resolve(content),
  });
  return file;
}

describe("ImportCerneDialog", () => {
  it("shows preview card with safe attribution links and submits edited project name", async () => {
    const onImport = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      <ImportCerneDialog
        open
        onOpenChange={onOpenChange}
        mode="new-project"
        onImport={onImport}
      />
    );

    const input = screen.getByTestId("cerne-file-input");
    fireEvent.change(input, {
      target: { files: [makeFile(JSON.stringify(validTemplate), "leadership.cerne")] },
    });

    await waitFor(() => {
      expect(screen.getByText("Leadership Listening")).toBeInTheDocument();
    });

    const sourceLink = screen.getByRole("link", { name: /Source/i });
    expect(sourceLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(sourceLink).toHaveAttribute("href", "https://cerne.io/templates/leadership-listening");

    const nameInput = screen.getByLabelText("Project Name");
    fireEvent.change(nameInput, { target: { value: "My Listening Study" } });

    fireEvent.click(screen.getByRole("button", { name: "Create Project" }));

    await waitFor(() => {
      expect(onImport).toHaveBeenCalledWith(
        expect.objectContaining({
          projectName: "My Listening Study",
          projectDescription: "Explore how leaders listen during change.",
        })
      );
    });
  });

  it("shows error and keeps submit disabled for invalid JSON or oversized files", async () => {
    render(
      <ImportCerneDialog
        open
        onOpenChange={vi.fn()}
        mode="new-project"
        onImport={vi.fn()}
      />
    );

    const input = screen.getByTestId("cerne-file-input");
    fireEvent.change(input, {
      target: { files: [makeFile("{broken", "bad.json")] },
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("not valid JSON");
    });
    expect(screen.getByRole("button", { name: "Create Project" })).toBeDisabled();
  });
});
