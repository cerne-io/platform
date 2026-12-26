import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStoryImport } from '../useStoryImport';
import * as storyOps from '../collect/form-submission/storyOperations';
import * as csvImportUtils from '@/utils/story/csvImportUtils';
import { useToast } from '@/components/ui/use-toast';
import { useProject } from '@/contexts/ProjectContext';

vi.mock('@/components/ui/use-toast', () => ({
  useToast: vi.fn(),
}));

vi.mock('@/contexts/ProjectContext', () => ({
  useProject: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
    },
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
}));

vi.mock('../collect/form-submission/storyOperations', () => ({
  submitAuthenticatedStory: vi.fn(),
}));

vi.mock('@/utils/story/csvImportUtils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/story/csvImportUtils')>();
  return {
    ...actual,
    parseCSVFile: vi.fn(),
    isCSVFile: vi.fn().mockReturnValue(true),
  };
});

describe('useStoryImport - transactional import', () => {
  const mockToast = vi.fn();
  const mockOnSuccess = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useToast).mockReturnValue({ toast: mockToast } as unknown as ReturnType<typeof useToast>);
    vi.mocked(useProject).mockReturnValue({
      activeProject: { id: 'project-123', user_id: 'user-1' },
      currentUserProjectRole: 'owner',
    } as unknown as ReturnType<typeof useProject>);
  });

  it('parses decimal triangle coords, clamps slider scores, falls back blank titles, and submits atomically', async () => {
    vi.mocked(storyOps.submitAuthenticatedStory).mockResolvedValue('story-uuid-1');
    vi.mocked(csvImportUtils.parseCSVFile).mockResolvedValue([
      {
        ID: 'not-a-uuid',
        Date: '2026-01-10',
        'Story Title': '   ',
        'Story Text': 'Narrative body',
        'Emotional Response': 'Hopeful',
        'Slider 1': '120',
        'Slider 1 Question Text': 'Clarity',
        'Slider 1 Left Label': 'Low',
        'Slider 1 Right Label': 'High',
        'Triangle 1': 'Support',
        'Triangle 1 X': '40.4',
        'Triangle 1 Y': '49.7',
        'Triangle 1 Top Label': 'Docs',
        'Triangle 1 Bottom Left Label': 'Peers',
        'Triangle 1 Bottom Right Label': 'Manager',
        'Team Role': 'Engineering',
      },
    ]);

    const { result } = renderHook(() => useStoryImport(mockOnSuccess));
    const dummyFile = new File(['csv content'], 'stories.csv', { type: 'text/csv' });

    await act(async () => {
      await result.current.importFile(dummyFile);
    });

    expect(storyOps.submitAuthenticatedStory).toHaveBeenCalledTimes(1);
    expect(storyOps.submitAuthenticatedStory).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Untitled Story',
        text: 'Narrative body',
        emotionalResponse: 'Hopeful',
        projectId: 'project-123',
        isImported: true,
        storySource: 'csv_import',
        createdAt: '2026-01-10T00:00:00.000Z',
        sliderResponses: [
          expect.objectContaining({
            questionId: 1,
            questionText: 'Clarity',
            value: 100,
            responseType: 'answered',
          }),
        ],
        triangleResponses: [
          expect.objectContaining({
            questionId: 1,
            questionText: 'Support',
            xPosition: 40.4,
            yPosition: 49.7,
            responseType: 'answered',
          }),
        ],
        participantResponses: [
          {
            questionId: 'team_role',
            questionText: 'Team Role',
            choiceId: 'Engineering',
            choiceText: 'Engineering',
          },
        ],
      }),
      'project-123',
      'user-1'
    );
    expect(mockOnSuccess).toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Import completed',
        description: 'Successfully imported 1 stories with their responses.',
        variant: 'default',
      })
    );
  });

  it('reports mixed success and failure counts accurately', async () => {
    vi.mocked(storyOps.submitAuthenticatedStory)
      .mockResolvedValueOnce('story-uuid-1')
      .mockResolvedValueOnce(null);

    vi.mocked(csvImportUtils.parseCSVFile).mockResolvedValue([
      { ID: '1', Date: '2026-01-01', 'Story Title': 'Story 1', 'Story Text': 'Text 1', 'Emotional Response': 'Calm' },
      { ID: '2', Date: '2026-01-02', 'Story Title': 'Story 2', 'Story Text': 'Text 2', 'Emotional Response': 'Tense' },
    ]);

    const { result } = renderHook(() => useStoryImport(mockOnSuccess));
    const dummyFile = new File(['csv content'], 'stories.csv', { type: 'text/csv' });

    await act(async () => {
      await result.current.importFile(dummyFile);
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Import completed',
        description: 'Successfully imported 1 stories with their responses. Failed to import 1 stories.',
        variant: 'destructive',
      })
    );
  });

  it('denies import and shows permission denied toast when user is not owner', async () => {
    vi.mocked(useProject).mockReturnValue({
      activeProject: { id: 'project-123', user_id: 'other-user' },
      currentUserProjectRole: 'editor',
    } as unknown as ReturnType<typeof useProject>);

    const { result } = renderHook(() => useStoryImport(mockOnSuccess));
    const dummyFile = new File(['csv content'], 'stories.csv', { type: 'text/csv' });

    await act(async () => {
      await result.current.importFile(dummyFile);
    });

    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Permission denied',
        description: 'Only the project owner can import stories.',
        variant: 'destructive',
      })
    );
    expect(mockOnSuccess).not.toHaveBeenCalled();
    expect(storyOps.submitAuthenticatedStory).not.toHaveBeenCalled();
  });

  it('imports into draft projects without a 15-story cap or get_user_roles RPC', async () => {
    const { supabase } = await import('@/integrations/supabase/client');
    vi.mocked(useProject).mockReturnValue({
      activeProject: { id: 'draft-proj-1', user_id: 'user-1', is_active: false },
      currentUserProjectRole: 'owner',
    } as unknown as ReturnType<typeof useProject>);
    vi.mocked(storyOps.submitAuthenticatedStory).mockResolvedValue('story-uuid-16');

    vi.mocked(csvImportUtils.parseCSVFile).mockResolvedValue([
      { ID: '16', Date: '2026-01-03', 'Story Title': 'Story 16', 'Story Text': 'Allowed in OSS', 'Emotional Response': 'Fine' },
    ]);

    const { result } = renderHook(() => useStoryImport(mockOnSuccess));
    const dummyFile = new File(['csv content'], 'stories.csv', { type: 'text/csv' });

    await act(async () => {
      await result.current.importFile(dummyFile);
    });

    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(storyOps.submitAuthenticatedStory).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Import completed',
        variant: 'default',
      })
    );
  });
});
