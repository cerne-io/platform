import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Project } from "@/types/project";

const mockFetchProjectImportMetadata = vi.fn();

vi.mock("@/services/cerneFormatService", () => ({
  fetchProjectImportMetadata: (...args: unknown[]) => mockFetchProjectImportMetadata(...args),
}));

import { ExportCerneDialog } from "../ExportCerneDialog";

const regularProject: Project = {
  id: "proj-1",
  name: "Team Retrospective",
  description: "Quarterly check-in",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  is_active: false,
  is_template: false,
  is_event_mode: false,
  activated_at: null,
  expires_at: null,
  is_archived: false,
  lifetime_stories_collected: 0,
  topup_story_capacity: 0,
  user_id: "user-1",
};

const templateProject: Project = {
  ...regularProject,
  id: "tpl-1",
  name: "Leadership Listening",
  is_template: true,
};

describe("ExportCerneDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchProjectImportMetadata.mockResolvedValue(null);
  });

  it("defaults to cerne.form for regular projects and exports with asTemplate: false", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);
    const onOpenChange = vi.fn();

    render(
      <ExportCerneDialog
        open
        onOpenChange={onOpenChange}
        project={regularProject}
        onExport={onExport}
      />
    );

    expect(screen.getByText(/moving to Cerne Cloud/i)).toBeInTheDocument();
    expect(screen.getByText(/Versioned, reusable recipe/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export \.cerne/i }));

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith({ asTemplate: false });
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("switches to template mode and submits normalized templateMeta and designNotes", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <ExportCerneDialog
        open
        onOpenChange={vi.fn()}
        project={regularProject}
        onExport={onExport}
      />
    );

    fireEvent.click(screen.getByLabelText(/Template/i));

    fireEvent.change(screen.getByLabelText("Slug"), { target: { value: "team-retro" } });
    fireEvent.change(screen.getByLabelText("Version"), { target: { value: "1.2.0" } });
    fireEvent.change(screen.getByLabelText("Facilitation Notes"), {
      target: { value: "Run with 10-20 participants." },
    });
    fireEvent.change(screen.getByLabelText("Design Notes"), {
      target: { value: "Chosen to surface tension early." },
    });

    fireEvent.click(screen.getByRole("button", { name: /Add co-author/i }));
    fireEvent.change(screen.getByLabelText("Co-author 1 name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText("Co-author 1 URL"), { target: { value: "https://example.com" } });

    fireEvent.click(screen.getByRole("button", { name: /Export Template/i }));

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith({
        asTemplate: true,
        templateMeta: {
          slug: "team-retro",
          version: "1.2.0",
          coAuthors: [{ name: "Ada Lovelace", url: "https://example.com" }],
          facilitationNotes: "Run with 10-20 participants.",
        },
        designNotes: "Chosen to surface tension early.",
      });
    });
  });

  it("blocks invalid slug and unsafe sourceUrl with inline errors", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <ExportCerneDialog
        open
        onOpenChange={vi.fn()}
        project={regularProject}
        onExport={onExport}
      />
    );

    fireEvent.click(screen.getByLabelText(/Template/i));
    fireEvent.change(screen.getByLabelText("Slug"), { target: { value: "Bad Slug!" } });
    fireEvent.click(screen.getByRole("button", { name: /Export Template/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/slug/i);
    });
    expect(onExport).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Slug"), { target: { value: "valid-slug" } });
    fireEvent.change(screen.getByLabelText("Source URL"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Export Template/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/sourceUrl/i);
    });
    expect(onExport).not.toHaveBeenCalled();
  });

  it("locks template projects to cerne.template mode", async () => {
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <ExportCerneDialog
        open
        onOpenChange={vi.fn()}
        project={templateProject}
        onExport={onExport}
      />
    );

    expect(
      screen.getByText("Templates always export as versioned cerne.template packages.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Form/i })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Slug")).toHaveValue("leadership-listening");

    fireEvent.click(screen.getByRole("button", { name: /Export Template/i }));

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith(
        expect.objectContaining({
          asTemplate: true,
          templateMeta: expect.objectContaining({
            slug: "leadership-listening",
            version: "1.0.0",
          }),
        })
      );
    });
  });

  it("pre-fills saved importMetadata and lets users clear optional fields", async () => {
    mockFetchProjectImportMetadata.mockResolvedValue({
      derivedFromTemplate: "saved-slug",
      templateVersion: "2.3.0",
      sourceUrl: "https://example.com/old",
      facilitationNotes: "Old notes",
      designNotes: "Old design",
      coAuthors: [{ name: "Old Author" }],
    });
    const onExport = vi.fn().mockResolvedValue(undefined);

    render(
      <ExportCerneDialog
        open
        onOpenChange={vi.fn()}
        project={templateProject}
        onExport={onExport}
      />
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Slug")).toHaveValue("saved-slug");
    });

    fireEvent.change(screen.getByLabelText("Source URL"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Facilitation Notes"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Design Notes"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove co-author" }));
    fireEvent.click(screen.getByRole("button", { name: /Export Template/i }));

    await waitFor(() => {
      expect(onExport).toHaveBeenCalledWith({
        asTemplate: true,
        templateMeta: {
          slug: "saved-slug",
          version: "2.3.0",
          coAuthors: [],
        },
        designNotes: "",
      });
    });
  });

  it("keeps dialog open and shows inline alert when onExport rejects", async () => {
    const onExport = vi.fn().mockRejectedValue(new Error("Server export error"));
    const onOpenChange = vi.fn();

    render(
      <ExportCerneDialog
        open
        onOpenChange={onOpenChange}
        project={regularProject}
        onExport={onExport}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Export \.cerne/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Server export error");
    });
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("does not overwrite user edits when metadata fetch resolves late", async () => {
    let resolveMeta!: (value: unknown) => void;
    mockFetchProjectImportMetadata.mockReturnValue(
      new Promise((resolve) => {
        resolveMeta = resolve;
      })
    );

    render(
      <ExportCerneDialog
        open
        onOpenChange={vi.fn()}
        project={templateProject}
        onExport={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const slugInput = screen.getByLabelText("Slug");
    fireEvent.change(slugInput, { target: { value: "my-edited-slug" } });

    resolveMeta({
      derivedFromTemplate: "stale-slug",
      templateVersion: "9.9.9",
      sourceUrl: "https://stale.example.com",
    });

    await waitFor(() => {
      expect(mockFetchProjectImportMetadata).toHaveBeenCalled();
    });
    expect(slugInput).toHaveValue("my-edited-slug");
    expect(screen.getByLabelText("Version")).toHaveValue("1.0.0");
    expect(screen.getByLabelText("Source URL")).toHaveValue("");
  });
});
