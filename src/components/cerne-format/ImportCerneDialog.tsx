import React, { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  FileCode2,
  Loader2,
  Upload,
} from "lucide-react";
import { parseCerneFile } from "@/services/cerneFormatService";
import { parseCerneJsonString, type CerneFile } from "@/utils/cerneFormat/schema";

interface ImportCerneDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "new-project" | "replace-current";
  hasExistingContent?: boolean;
  hasStories?: boolean;
  initialRawFile?: { name: string; content: string } | null;
  onImport: (payload: {
    cerne: CerneFile;
    projectName: string;
    projectDescription: string;
  }) => Promise<void>;
}

export const ImportCerneDialog: React.FC<ImportCerneDialogProps> = ({
  open,
  onOpenChange,
  mode,
  hasExistingContent = false,
  hasStories = false,
  initialRawFile = null,
  onImport,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [cerne, setCerne] = useState<CerneFile | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseIssues, setParseIssues] = useState<string[]>([]);
  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setIsDragging(false);
      setFileName(null);
      setCerne(null);
      setParseError(null);
      setParseIssues([]);
      setProjectName("");
      setProjectDescription("");
      setIsSubmitting(false);
      setSubmitError(null);
      return;
    }

    if (initialRawFile) {
      setFileName(initialRawFile.name);
      const result = parseCerneJsonString(initialRawFile.content);
      if (!result.ok) {
        setCerne(null);
        setParseError(result.error);
        setParseIssues(result.issues || []);
        setProjectName("");
        setProjectDescription("");
        return;
      }
      setCerne(result.data);
      setParseError(null);
      setParseIssues([]);
      setProjectName(result.data.metadata.title);
      setProjectDescription(result.data.metadata.description || "");
    }
  }, [open, initialRawFile]);

  const handleFile = async (file: File) => {
    setFileName(file.name);
    setCerne(null);
    setParseError(null);
    setParseIssues([]);
    setSubmitError(null);

    const result = await parseCerneFile(file);
    if (!result.ok) {
      setParseError(result.error);
      setParseIssues(result.issues || []);
      return;
    }

    setCerne(result.data);
    setProjectName(result.data.metadata.title);
    setProjectDescription(result.data.metadata.description || "");
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cerne || isSubmitting) return;
    if (mode === "new-project" && !projectName.trim()) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onImport({
        cerne,
        projectName: projectName.trim() || cerne.metadata.title,
        projectDescription: projectDescription.trim(),
      });
      onOpenChange(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to import form.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const sliderCount = cerne ? cerne.signifiers.filter((s) => s.type === "slider").length : 0;
  const triangleCount = cerne ? cerne.signifiers.filter((s) => s.type === "triangle").length : 0;
  const emotionalCount = cerne
    ? cerne.signifiers.filter((s) => s.type === "emotional_response").length
    : 0;
  const choiceCount = cerne
    ? cerne.signifiers.filter((s) => s.type === "single_select" || s.type === "multi_select")
        .length + cerne.demographics.length
    : 0;
  const locales = cerne
    ? Array.from(new Set([cerne.metadata.language, ...(cerne.metadata.enabledLanguages || [])]))
    : [];

  return (
    <Dialog open={open} onOpenChange={isSubmitting ? undefined : onOpenChange}>
      <DialogContent className="sm:max-w-[540px] max-h-[85vh] overflow-y-auto bg-background border border-border/80 rounded-xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <FileCode2 className="h-5 w-5 text-primary" />
            {mode === "new-project" ? "Import Project Design" : "Import Into This Form"}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Upload a saved project design file.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleConfirm(e)} className="space-y-4">
          {/* File Drop Zone */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Choose a .cerne or .json file to import"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
              isDragging
                ? "border-primary bg-primary/5"
                : "border-border/80 hover:border-primary/50 bg-muted/20"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".cerne,.json,application/json"
              className="hidden"
              data-testid="cerne-file-input"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = "";
              }}
            />
            <Upload className="mx-auto h-6 w-6 text-muted-foreground mb-2" />
            <p className="text-sm font-medium text-foreground">
              {fileName ? fileName : "Drop a project design file here, or click to browse"}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Accepts .cerne and .json (max 250 KB)</p>
          </div>

          {/* Parse Error */}
          {parseError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive space-y-1.5"
            >
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{parseError}</span>
              </div>
              {parseIssues.length > 0 && (
                <ul className="list-disc ml-6 space-y-0.5 text-destructive/90">
                  {parseIssues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Valid Preview Card */}
          {cerne && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border/80 bg-muted/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-xs">
                    {cerne.type === "cerne.template" ? "Template" : "Form"}
                  </Badge>
                  {locales.map((code) => (
                    <Badge key={code} variant="secondary" className="text-xs">
                      {code}
                    </Badge>
                  ))}
                </div>

                <div>
                  <p className="text-sm font-semibold text-foreground">{cerne.metadata.title}</p>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                    {cerne.prompt.question}
                  </p>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>1 story prompt</span>
                  {emotionalCount > 0 && <span>{emotionalCount} emotional response</span>}
                  {sliderCount > 0 && (
                    <span>
                      {sliderCount} {sliderCount === 1 ? "slider" : "sliders"}
                    </span>
                  )}
                  {triangleCount > 0 && (
                    <span>
                      {triangleCount} {triangleCount === 1 ? "triangle" : "triangles"}
                    </span>
                  )}
                  {choiceCount > 0 && (
                    <span>
                      {choiceCount} {choiceCount === 1 ? "choice question" : "choice questions"}
                    </span>
                  )}
                </div>

                {cerne.type === "cerne.template" && (
                  <div className="pt-2 border-t border-border/60 text-xs text-muted-foreground space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Template:</span>
                      <span className="font-medium text-foreground">{cerne.template.slug}</span>
                      <span>v{cerne.template.version}</span>
                      {cerne.template.sourceUrl && (
                        <a
                          href={cerne.template.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 text-primary hover:underline ml-1"
                        >
                          Source <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                    {cerne.template.coAuthors.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span>By:</span>
                        {cerne.template.coAuthors.map((author, idx) =>
                          author.url ? (
                            <a
                              key={idx}
                              href={author.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                            >
                              {author.name}
                            </a>
                          ) : (
                            <span key={idx}>{author.name}</span>
                          )
                        )}
                      </div>
                    )}
                    {cerne.template.facilitationNotes && (
                      <details className="pt-1">
                        <summary className="cursor-pointer font-medium text-foreground">
                          Facilitation notes
                        </summary>
                        <p className="mt-1 whitespace-pre-wrap">{cerne.template.facilitationNotes}</p>
                      </details>
                    )}
                  </div>
                )}

                {cerne.designNotes && (
                  <details className="pt-2 border-t border-border/60 text-xs text-muted-foreground">
                    <summary className="cursor-pointer font-medium text-foreground">
                      Design notes
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap">{cerne.designNotes}</p>
                  </details>
                )}
              </div>

              {mode === "new-project" ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="import-project-name" className="text-xs font-medium">
                      Project Name
                    </Label>
                    <Input
                      id="import-project-name"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder="Enter project name"
                      maxLength={150}
                      disabled={isSubmitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="import-project-description" className="text-xs font-medium">
                      Description (optional)
                    </Label>
                    <Textarea
                      id="import-project-description"
                      value={projectDescription}
                      onChange={(e) => setProjectDescription(e.target.value)}
                      placeholder="Brief description of this inquiry"
                      maxLength={1000}
                      rows={2}
                      disabled={isSubmitting}
                    />
                  </div>
                </div>
              ) : (
                (hasExistingContent || hasStories) && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <p>
                      {hasStories
                        ? "This project already has submitted stories. Importing will replace the current form questions and may affect consistency with existing responses."
                        : "Importing will replace the current questions in this form builder and publish the imported structure."}
                    </p>
                  </div>
                )
              )}
            </div>
          )}

          {submitError && (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              {submitError}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                !cerne ||
                isSubmitting ||
                (mode === "new-project" && !projectName.trim())
              }
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Importing...
                </>
              ) : mode === "new-project" ? (
                "Create Project"
              ) : (
                "Replace Form"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
