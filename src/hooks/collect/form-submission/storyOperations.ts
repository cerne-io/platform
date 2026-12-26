import { apiFetch } from "@/lib/localClient";
import { buildStorySubmissionPayload } from './publicSubmissionHandler';
import { StoryData } from './types';
import { debugError } from "@/utils/debugLogger";

/**
 * Saves an authenticated story and all its responses in one server transaction.
 */
export const submitAuthenticatedStory = async (
  formData: StoryData,
  projectId?: string,
  userId?: string
): Promise<string | null> => {
  const finalProjectId = projectId || formData.projectId;
  if (!finalProjectId) {
    debugError("DB SAVE ERROR - No project ID provided for authenticated story submission");
    return null;
  }

  try {
    const res = await apiFetch("/api/db/submit-story", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: finalProjectId,
        formId: formData.formId || null,
        userId: userId || null,
        isImported: Boolean(formData.isImported),
        storySource: formData.storySource || null,
        transcriptionStatus: "completed",
        createdAt: formData.createdAt || null,
        ...buildStorySubmissionPayload(formData),
      }),
    });

    if (!res.ok) {
      debugError("Authenticated story submission failed:", res.status);
      return null;
    }

    const body = (await res.json()) as { storyId?: string };
    if (!body?.storyId) return null;

    const { queryClient } = await import('@/lib/queryClient');
    const { storiesQueryKey } = await import('@/hooks/queries/useStoriesQuery');
    void queryClient.invalidateQueries({ queryKey: storiesQueryKey(finalProjectId) });

    return body.storyId;
  } catch (error) {
    debugError("Error in submitAuthenticatedStory:", error);
    return null;
  }
};
