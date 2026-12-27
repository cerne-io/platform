import React, { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertCircle, Download, Loader2, Plus, Trash2 } from "lucide-react";
import type { Project } from "@/types/project";
import {
  fetchProjectImportMetadata,
  type ExportCerneOptions,
} from "@/services/cerneFormatService";
import { slugifyCerneName } from "@/utils/cerneFormat/mapper";
import { CerneTemplateMetaSchema } from "@/utils/cerneFormat/schema";

interface CoAuthorDraft {
  name: string;
  organization: string;
  url: string;
}

export interface ExportCerneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project | null;
  onExport: (options: ExportCerneOptions) => Promise<void>;
}

const MAX_CO_AUTHORS = 10;

export const ExportCerneDialog: React.FC<ExportCerneDialogProps> = ({
  open,
  onOpenChange,
  project,
  onExport,
}) => {
  const isTemplateProject = Boolean(project?.is_template);
  const [exportType, setExportType] = useState<"form" | "template">("form");
  const [slug, setSlug] = useState("");
  const [version, setVersion] = useState("1.0.0");
  const [sourceUrl, setSourceUrl] = useState("");
  const [facilitationNotes, setFacilitationNotes] = useState("");
  const [designNotes, setDesignNotes] = useState("");
  const [coAuthors, setCoAuthors] = useState<CoAuthorDraft[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasEditedRef = useRef(false);

  const projectId = project?.id;
  const projectName = project?.name;

  useEffect(() => {
    if (!open || !projectId) return;

    const lockedTemplate = isTemplateProject;
    hasEditedRef.current = false;
    setExportType(lockedTemplate ? "template" : "form");
    setSlug(slugifyCerneName(projectName || ""));
    setVersion("1.0.0");
    setSourceUrl("");
    setFacilitationNotes("");
    setDesignNotes("");
    setCoAuthors([]);
    setIsSubmitting(false);
    setError(null);

    let cancelled = false;
    void fetchProjectImportMetadata(projectId, lockedTemplate)
      .then((meta) => {
        if (cancelled || !meta || hasEditedRef.current) return;
        if (meta.derivedFromTemplate) setSlug(meta.derivedFromTemplate);
        if (meta.templateVersion) setVersion(meta.templateVersion);
        if (meta.sourceUrl) setSourceUrl(meta.sourceUrl);
        if (meta.facilitationNotes) setFacilitationNotes(meta.facilitationNotes);
        if (meta.designNotes) setDesignNotes(meta.designNotes);
        if (meta.coAuthors && meta.coAuthors.length > 0) {
          setCoAuthors(
            meta.coAuthors.map((author) => ({
              name: author.name || "",
              organization: author.organization || "",
              url: author.url || "",
            }))
          );
        }
      })
      .catch(() => {
        // Stay on default export values if metadata fetch fails
      });

    return () => {
      cancelled = true;
    };
  }, [open, projectId, isTemplateProject, projectName]);

  const handleAddCoAuthor = () => {
    if (coAuthors.length >= MAX_CO_AUTHORS) return;
    hasEditedRef.current = true;
    setCoAuthors((prev) => [...prev, { name: "", organization: "", url: "" }]);
  };

  const handleUpdateCoAuthor = (
    index: number,
    field: keyof CoAuthorDraft,
    value: string
  ) => {
    hasEditedRef.current = true;
    setCoAuthors((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveCoAuthor = (index: number) => {
    hasEditedRef.current = true;
    setCoAuthors((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project || isSubmitting) return;
    setError(null);

    if (exportType === "form") {
      setIsSubmitting(true);
      try {
        await onExport({ asTemplate: false });
        onOpenChange(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not export this form.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const normalizedCoAuthors = coAuthors
      .map((row) => ({
        name: row.name.trim(),
        organization: row.organization.trim(),
        url: row.url.trim(),
      }))
      .filter((row) => row.name || row.organization || row.url)
      .map((row) => ({
        name: row.name,
        ...(row.organization ? { organization: row.organization } : {}),
        ...(row.url ? { url: row.url } : {}),
      }));

    const candidateMeta = {
      slug: slug.trim(),
      version: version.trim(),
      ...(sourceUrl.trim() ? { sourceUrl: sourceUrl.trim() } : {}),
      coAuthors: normalizedCoAuthors,
      ...(facilitationNotes.trim()
        ? { facilitationNotes: facilitationNotes.trim() }
        : {}),
    };

    const parsed = CerneTemplateMetaSchema.safeParse(candidateMeta);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      const path = first?.path.join(".");
      setError(
        first
          ? path
            ? `${path}: ${first.message}`
            : first.message
          : "Template metadata is invalid."
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await onExport({
        asTemplate: true,
        templateMeta: parsed.data,
        designNotes: designNotes.trim(),
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export this template.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const effectiveFilename = `${slug.trim() || "cerne-form"}.cerne`;

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isTemplateProject ? "Export Template Package" : "Export .cerne File"}
          </DialogTitle>
          <DialogDescription>
            {isTemplateProject
              ? "Templates always export as versioned cerne.template packages."
              : "Choose whether to export a working form snapshot or a reusable template package."}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {!isTemplateProject && (
            <RadioGroup
              value={exportType}
              onValueChange={(value) => {
                setExportType(value === "template" ? "template" : "form");
                setError(null);
              }}
              className="gap-2.5"
            >
              <label
                htmlFor="export-type-form"
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  exportType === "form"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <RadioGroupItem value="form" id="export-type-form" className="mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium leading-none">
                    Form <span className="font-mono text-xs text-muted-foreground">(cerne.form)</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Snapshot of this project&apos;s form — best for backups, moving to Cerne Cloud, or sharing a working copy with a colleague.
                  </p>
                </div>
              </label>

              <label
                htmlFor="export-type-template"
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                  exportType === "template"
                    ? "border-primary bg-primary/5"
                    : "border-border hover:bg-muted/40"
                }`}
              >
                <RadioGroupItem value="template" id="export-type-template" className="mt-0.5" />
                <div className="space-y-0.5">
                  <div className="text-sm font-medium leading-none">
                    Template{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      (cerne.template)
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Versioned, reusable recipe — adds a slug, version, co-authors, and facilitation notes for publishing or reusing across sessions.
                  </p>
                </div>
              </label>
            </RadioGroup>
          )}

          {exportType === "template" && (
            <div className="space-y-3 rounded-lg border border-border/80 bg-muted/20 p-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="export-template-slug">Slug</Label>
                  <Input
                    id="export-template-slug"
                    value={slug}
                    onChange={(e) => {
                      hasEditedRef.current = true;
                      setSlug(e.target.value);
                    }}
                    placeholder="team-retrospective"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    File: <span className="font-mono">{effectiveFilename}</span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="export-template-version">Version</Label>
                  <Input
                    id="export-template-version"
                    value={version}
                    onChange={(e) => {
                      hasEditedRef.current = true;
                      setVersion(e.target.value);
                    }}
                    placeholder="1.0.0"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="export-template-facilitation">Facilitation Notes</Label>
                <Textarea
                  id="export-template-facilitation"
                  value={facilitationNotes}
                  onChange={(e) => {
                    hasEditedRef.current = true;
                    setFacilitationNotes(e.target.value);
                  }}
                  placeholder="Guidance for running the session (group size, timing, framing)..."
                  rows={2}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="export-template-design">Design Notes</Label>
                <Textarea
                  id="export-template-design"
                  value={designNotes}
                  onChange={(e) => {
                    hasEditedRef.current = true;
                    setDesignNotes(e.target.value);
                  }}
                  placeholder="Rationale behind the prompt, sliders, or triangles..."
                  rows={2}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="export-template-source-url">Source URL</Label>
                <Input
                  id="export-template-source-url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => {
                    hasEditedRef.current = true;
                    setSourceUrl(e.target.value);
                  }}
                  placeholder="https://cerne.io/templates/..."
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Co-authors</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddCoAuthor}
                    disabled={coAuthors.length >= MAX_CO_AUTHORS}
                    className="h-7 gap-1 px-2 text-xs"
                  >
                    <Plus className="h-3 w-3" />
                    Add co-author
                  </Button>
                </div>

                {coAuthors.map((author, index) => (
                  <div
                    key={index}
                    className="space-y-2 rounded-md border border-border bg-background p-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        value={author.name}
                        onChange={(e) => handleUpdateCoAuthor(index, "name", e.target.value)}
                        placeholder="Name"
                        aria-label={`Co-author ${index + 1} name`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveCoAuthor(index)}
                        aria-label="Remove co-author"
                        className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={author.organization}
                        onChange={(e) =>
                          handleUpdateCoAuthor(index, "organization", e.target.value)
                        }
                        placeholder="Organization (optional)"
                        aria-label={`Co-author ${index + 1} organization`}
                      />
                      <Input
                        value={author.url}
                        onChange={(e) => handleUpdateCoAuthor(index, "url", e.target.value)}
                        placeholder="URL (optional, https://...)"
                        aria-label={`Co-author ${index + 1} URL`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting || !project} className="gap-1.5">
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Exporting...
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  {exportType === "template" ? "Export Template" : "Export .cerne"}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
