import { useState } from "react";
import { useToast } from "@/components/ui/use-toast";
import { useProject } from "@/contexts/ProjectContext";
import { parseCSVFile, convertCSVToStories, isCSVFile } from "@/utils/story/csvImportUtils";
import { submitAuthenticatedStory } from "@/hooks/collect/form-submission/storyOperations";
import type { StoryData } from "@/hooks/collect/form-submission/types";
import { supabase } from "@/integrations/supabase/client";
import { debugError } from "@/utils/debugLogger";

interface ImportedSliderResponse {
  question_id: number | string;
  question_text?: string;
  value?: number;
  left_label?: string;
  right_label?: string;
}

interface ImportedTriangleResponse {
  question_id: number | string;
  question_text?: string;
  x_position?: number;
  y_position?: number;
  top_label?: string;
  bottom_left_label?: string;
  bottom_right_label?: string;
}

interface ImportedParticipantResponse {
  question_id: string;
  question_text?: string;
  response?: string;
}

interface ImportedStory {
  title?: string;
  text?: string;
  feeling?: string;
  date?: string;
  additional_comments?: string;
  sliderResponses?: ImportedSliderResponse[];
  triangleResponses?: ImportedTriangleResponse[];
  participantResponses?: ImportedParticipantResponse[];
  [key: string]: unknown;
}

interface ImportResults {
  successCount: number;
  errorCount: number;
}

const parseQuestionNumericId = (id: number | string | undefined, fallback: number = 0): number => {
  if (typeof id === 'number') return id;
  if (typeof id === 'string') {
    const parsed = parseInt(id, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
  }
  return fallback;
};

const clampScore = (n: number): number => Math.max(0, Math.min(100, n));

const buildImportedStoryData = (story: ImportedStory, projectId: string): StoryData => {
  let createdAt: string | undefined;
  if (typeof story.date === "string" && story.date.trim()) {
    const parsed = new Date(story.date.trim());
    if (!Number.isNaN(parsed.getTime())) {
      createdAt = parsed.toISOString();
    }
  }

  return {
    title: (story.title as string)?.trim() || "Untitled Story",
    text: (story.text as string) || "",
    emotionalResponse: (story.feeling as string) || "",
    additionalComments: (story.additional_comments as string) || "",
    createdAt,
    sliderResponses: (Array.isArray(story.sliderResponses) ? story.sliderResponses : [])
      .filter((s) => typeof s.value === "number" && Number.isFinite(s.value))
      .map((slider, idx) => ({
        questionId: Math.max(0, parseQuestionNumericId(slider.question_id, idx + 1)),
        questionText: slider.question_text || `Slider Question ${slider.question_id}`,
        value: clampScore(slider.value as number),
        responseType: "answered",
        leftLabel: slider.left_label || "",
        rightLabel: slider.right_label || "",
      })),
    triangleResponses: (Array.isArray(story.triangleResponses) ? story.triangleResponses : [])
      .filter(
        (t) =>
          typeof t.x_position === "number" &&
          Number.isFinite(t.x_position) &&
          typeof t.y_position === "number" &&
          Number.isFinite(t.y_position)
      )
      .map((triangle, idx) => ({
        questionId: Math.max(0, parseQuestionNumericId(triangle.question_id, idx + 1)),
        questionText: triangle.question_text || `Triangle Question ${triangle.question_id}`,
        xPosition: clampScore(triangle.x_position as number),
        yPosition: clampScore(triangle.y_position as number),
        topLabel: triangle.top_label || "",
        bottomLeftLabel: triangle.bottom_left_label || "",
        bottomRightLabel: triangle.bottom_right_label || "",
        responseType: "answered",
      })),
    participantResponses: (Array.isArray(story.participantResponses) ? story.participantResponses : [])
      .filter((r) => String(r.question_id ?? "").trim().length > 0)
      .map((r) => {
        const value = String(r.response ?? "");
        return {
          questionId: String(r.question_id).trim(),
          questionText: r.question_text || "",
          choiceId: value,
          choiceText: value,
        };
      }),
    projectId,
    isImported: true,
    storySource: "csv_import",
  };
};

export const useStoryImport = (onImportSuccess: () => void) => {
  const [isImporting, setIsImporting] = useState(false);
  const { toast } = useToast();
  const { activeProject, currentUserProjectRole } = useProject();

  const validateProject = (): boolean => {
    if (!activeProject?.id) {
      toast({
        title: "No active project",
        description: "Please select a project before importing stories.",
        variant: "destructive"
      });
      return false;
    }
    return true;
  };

  const validateFileType = (file: File): boolean => {
    if (!isCSVFile(file)) {
      toast({
        title: "Invalid file type",
        description: "Please upload a CSV file.",
        variant: "destructive"
      });
      return false;
    }
    return true;
  };

  const importFile = async (file: File): Promise<void> => {
    if (!activeProject?.id || !validateFileType(file)) return;

    setIsImporting(true);

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();

      if (userError) {
        debugError("Error getting current user:", userError);
        throw new Error("Could not authenticate user");
      }

      const userId = userData.user?.id;

      // Defensive check: Only project owner can import stories
      const isOwner = currentUserProjectRole === 'owner' || (userId && activeProject.user_id === userId);
      if (!isOwner) {
        toast({
          title: "Permission denied",
          description: "Only the project owner can import stories.",
          variant: "destructive"
        });
        setIsImporting(false);
        return;
      }

      const csvData = await parseCSVFile(file);
      const storiesToImport = convertCSVToStories(csvData) as ImportedStory[];

      const importResults = await importStories(storiesToImport, activeProject.id, userId);
      handleImportResults(importResults);

    } catch (error) {
      debugError("Error parsing CSV:", error);
      toast({
        title: "Import failed",
        description: error instanceof Error ? error.message : "Failed to parse CSV file.",
        variant: "destructive"
      });
    } finally {
      setIsImporting(false);
    }
  };

  const importStories = async (storiesToImport: ImportedStory[], projectId: string, userId?: string): Promise<ImportResults> => {
    let successCount = 0;
    let errorCount = 0;
    const IMPORT_BATCH_SIZE = 5;

    const importSingleStory = async (story: ImportedStory) => {
      try {
        const formData = buildImportedStoryData(story, projectId);
        const storyId = await submitAuthenticatedStory(formData, projectId, userId);
        return { status: storyId ? ("ok" as const) : ("error" as const) };
      } catch (error) {
        debugError("Error importing story:", error);
        return { status: "error" as const };
      }
    };

    for (let i = 0; i < storiesToImport.length; i += IMPORT_BATCH_SIZE) {
      const batch = storiesToImport.slice(i, i + IMPORT_BATCH_SIZE);
      const batchResults = await Promise.all(batch.map(importSingleStory));

      for (const res of batchResults) {
        if (res.status === "ok") {
          successCount++;
        } else {
          errorCount++;
        }
      }
    }

    return { successCount, errorCount };
  };

  const handleImportResults = ({ successCount, errorCount }: ImportResults) => {
    if (successCount > 0) {
      toast({
        title: "Import completed",
        description: `Successfully imported ${successCount} stories with their responses.${errorCount > 0 ? ` Failed to import ${errorCount} stories.` : ''}`,
        variant: errorCount > 0 ? "destructive" : "default"
      });

      onImportSuccess();
    } else {
      toast({
        title: "Import failed",
        description: `Failed to import any stories. Please check your CSV format and try again.`,
        variant: "destructive"
      });
    }
  };

  return {
    isImporting,
    validateProject,
    importFile
  };
};
