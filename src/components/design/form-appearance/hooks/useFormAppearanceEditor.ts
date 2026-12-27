import { useState, useEffect, useRef, useCallback } from "react";
import { debugError, debugWarn } from "@/utils/debugLogger";
import { useLocation } from "react-router-dom";
import { useAppearanceState } from "./useAppearanceState";
import { useAuthCheck } from "./useAuthCheck";
import { useSaveAppearance } from "./useSaveAppearance";
import { useProjectResolution } from "./useProjectResolution";
import { defaultAppearance, FormAppearance } from "../types";
import { fetchActivityResponse } from "@/services/supabaseSync/operations/fetch/fetchActivityResponse";
import { validateAppearanceData } from "../utils/appearanceValidation";
import { useTemplateStatus } from "./useTemplateStatus";

import { toast } from "@/components/ui/use-toast";

export const useFormAppearanceEditor = (projectId?: string) => {
  const [isLoading, setIsLoading] = useState(true);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [resolutionError, setResolutionError] = useState<string | null>(null);
  const [hasBlobUrl, setHasBlobUrl] = useState(false);
  const { pathname, search } = useLocation();
  const currentRoute = pathname + search;
  const isEditing = useRef(false);
  const [lastSavedAppearance, setLastSavedAppearance] = useState<FormAppearance | null>(null);

  // Check project resolution status
  const {
    isResolving: isResolvingProject,
    resolutionError: projResError,
    debugInfo: projectResolutionDebugInfo
  } = useProjectResolution(projectId);

  // Use the original projectId 
  const effectiveProjectId = projectId;

  // Check authentication status
  const { isAuthenticated, authChecked } = useAuthCheck();

  // Check if this is a template project
  const {
    isTemplateProject,
    isReadOnly,
    canSaveChanges
  } = useTemplateStatus(effectiveProjectId);

  // Form appearance state
  const {
    appearance,
    setAppearance,
    handleBackgroundColorChange,
    handleHeaderTextChange,
    handleSubheaderTextChange,
    resetAppearance
  } = useAppearanceState(lastSavedAppearance || null);

  // Save appearance hook
  const { isSaving, saveAppearance } = useSaveAppearance();

  // Debug information for development
  const editorDebugInfo = {
    effectiveProjectId,
    appearance,
    isAuthenticated,
    authChecked,
    isTemplateProject,
    isReadOnly,
    isEditing: isEditing.current,
    projectResolutionInfo: projectResolutionDebugInfo
  };

  // Load appearance data from the database
  const loadAppearance = useCallback(async (forceRefresh = false) => {
    if (!effectiveProjectId) {
      debugError("Cannot load appearance without a project ID");
      return false;
    }

    // Don't reload if we're currently editing to prevent losing changes
    if (isEditing.current && !forceRefresh) {
      return false;
    }

    try {
      setIsLoading(true);

      // IMPORTANT: Always load from the build phase for form appearance
      // This is the only location where form appearance data should be stored
      const response = await fetchActivityResponse(
        effectiveProjectId,
        'build',
        'form-appearance',
        'form-appearance-editor',
        null, // Default value
        null, // Response key
        true  // Force refresh to bypass cache
      );

      if (response) {

        // Validate and sanitize the response data
        const validatedAppearance = validateAppearanceData(response);
        setAppearance(validatedAppearance);
        setLastSavedAppearance(validatedAppearance);
        setAppearanceError(null);
        return true;
      } else {
        setAppearance({ ...defaultAppearance });
        setLastSavedAppearance({ ...defaultAppearance });
        return false;
      }
    } catch (err) {
      debugError("Error loading form appearance:", err);
      setAppearance({ ...defaultAppearance });
      return false;
    } finally {
      setIsLoading(false);
    }
  }, [effectiveProjectId, setAppearance, setLastSavedAppearance]);

  // Initial load of appearance data
  useEffect(() => {
    if (effectiveProjectId) {
      void loadAppearance();
    }
  }, [effectiveProjectId, loadAppearance]);

  // Handle resolution errors
  useEffect(() => {
    setResolutionError(projResError);
    setIsResolving(isResolvingProject);
  }, [projResError, isResolvingProject]);

  // Mark we're editing when appearance changes
  useEffect(() => {
    if (!isLoading) {
      isEditing.current = true;
    }
  }, [appearance, isLoading]);

  // Handler for saving appearance via the atomic useSaveAppearance hook
  const handleSave = async () => {
    if (!effectiveProjectId) {
      setAppearanceError("Cannot save appearance: No project ID available");
      return false;
    }

    // Check if logoUrl is a blob URL - if so, the upload may have failed
    if (appearance.logoUrl && appearance.logoUrl.startsWith('blob:')) {
      debugWarn("Cannot save - logo upload may have failed or is still in progress.");
      toast({
        title: "Logo not uploaded",
        description: "The logo upload failed or is incomplete. Please try uploading again.",
        variant: "destructive"
      });
      return false;
    }

    const headerObj = typeof appearance.headerText === 'object' && appearance.headerText !== null
      ? appearance.headerText
      : { en: appearance.headerText || "" };
    const subheaderObj = typeof appearance.subheaderText === 'object' && appearance.subheaderText !== null
      ? appearance.subheaderText
      : { en: appearance.subheaderText || "" };
    const normalizedAppearance: FormAppearance = {
      ...appearance,
      headerText: headerObj,
      subheaderText: subheaderObj,
    };

    try {
      const saved = await saveAppearance(effectiveProjectId, normalizedAppearance, currentRoute);
      if (!saved) {
        return false;
      }
      setAppearance(normalizedAppearance);
      setLastSavedAppearance(normalizedAppearance);
      setAppearanceError(null);
      isEditing.current = false;
      return true;
    } catch (err) {
      debugError("Error saving form appearance:", err);
      setAppearanceError("Error saving: " + (err instanceof Error ? err.message : "Unknown error"));
      toast({
        title: "Save error",
        description: "An error occurred while saving the form appearance.",
        variant: "destructive"
      });
      return false;
    }
  };

  // Handler for resetting appearance to defaults
  const handleReset = () => {
    resetAppearance();
    isEditing.current = true;
  };

  // Handler for reloading appearance from the database
  const handleReload = () => {
    isEditing.current = false;
    void loadAppearance(true); // Force refresh from database
  };

  // Handler for fixing blob URLs in appearance
  const handleBlobUrlFixed = () => {
    setHasBlobUrl(false);
  };

  return {
    appearance,
    isLoading,
    isSaving,
    isAuthenticated,
    authChecked,
    debugInfo: editorDebugInfo, // Return renamed debug info
    isResolving,
    resolutionError,
    hasBlobUrl,
    appearanceError,
    canSaveChanges,
    handleSave,
    handleReset,
    handleBackgroundColorChange,
    handleHeaderTextChange,
    handleSubheaderTextChange,
    handleReload,
    handleBlobUrlFixed,
    projectId: effectiveProjectId,
    currentRoute
  };
};
