import { describe, it, expect, vi } from 'vitest';
import { parseFormConfigRows, type ActivityResponseRow } from '../publicFormService';

vi.mock('@/integrations/supabase/client', () => ({
  supabase: { rpc: vi.fn() },
}));

describe('parseFormConfigRows', () => {
  it('extracts custom headerText and subheaderText from form-appearance-editor row', async () => {
    const rows: ActivityResponseRow[] = [
      {
        id: 'row-1',
        ar_project_id: 'proj-1',
        ar_phase_id: 'build',
        ar_step_id: 'form-appearance',
        ar_activity_id: 'form-appearance-editor',
        ar_response: {
          headerText: { en: 'Share Your Voice', es: 'Comparte tu voz' },
          subheaderText: 'Tell us what happened',
        },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ];

    const result = await parseFormConfigRows(rows, 'proj-1');

    expect(result?.headerText).toEqual({ en: 'Share Your Voice', es: 'Comparte tu voz' });
    expect(result?.subheaderText).toBe('Tell us what happened');
  });

  it('picks the newest form-appearance-editor row by created_at when multiple exist', async () => {
    const rows: ActivityResponseRow[] = [
      {
        id: 'old-row',
        ar_project_id: 'proj-1',
        ar_phase_id: 'collection',
        ar_step_id: 'form-appearance',
        ar_activity_id: 'form-appearance-editor',
        ar_response: { headerText: 'Old Header', subheaderText: 'Old Subheader' },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 'new-row',
        ar_project_id: 'proj-1',
        ar_phase_id: 'build',
        ar_step_id: 'form-appearance',
        ar_activity_id: 'form-appearance-editor',
        ar_response: { headerText: 'New Header', subheaderText: 'New Subheader' },
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];

    const result = await parseFormConfigRows(rows, 'proj-1');

    expect(result?.headerText).toBe('New Header');
    expect(result?.subheaderText).toBe('New Subheader');
  });

  it('leaves headerText and subheaderText undefined when appearance row is absent', async () => {
    const result = await parseFormConfigRows([], 'proj-1');

    expect(result?.headerText).toBeUndefined();
    expect(result?.subheaderText).toBeUndefined();
  });

  it('prefers updated_at over created_at and collection/public-form over fallback rows', async () => {
    const rows: ActivityResponseRow[] = [
      {
        id: 'draft-builder',
        ar_project_id: 'proj-1',
        ar_phase_id: 'design',
        ar_step_id: 'form-builder',
        ar_activity_id: 'form-builder-questions',
        ar_response: [{ id: 'draft', type: 'story-question', label: 'Draft Question' }],
        created_at: '2026-03-01T00:00:00Z',
        updated_at: '2026-03-01T00:00:00Z',
      },
      {
        id: 'published-builder',
        ar_project_id: 'proj-1',
        ar_phase_id: 'collection',
        ar_step_id: 'public-form',
        ar_activity_id: 'form-builder-questions',
        ar_response: [{ id: 'pub', type: 'story-question', label: 'Published Question' }],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'participant-array',
        ar_project_id: 'proj-1',
        ar_phase_id: 'collection',
        ar_step_id: 'questions',
        ar_activity_id: 'participant-questions',
        ar_response: [{ id: 'role', label: 'Role', choices: [{ id: 'a', label: 'A' }] }],
        created_at: '2026-03-01T00:00:00Z',
        updated_at: '2026-03-01T00:00:00Z',
      },
      {
        id: 'participant-public',
        ar_project_id: 'proj-1',
        ar_phase_id: 'collection',
        ar_step_id: 'public-form',
        ar_activity_id: 'participant-questions',
        ar_response: {
          includePreferNotToSay: false,
          participantQuestions: [{ id: 'role', label: 'Role', choices: [{ id: 'a', label: 'A' }] }],
        },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
      {
        id: 'appearance-older-created-newer-updated',
        ar_project_id: 'proj-1',
        ar_phase_id: 'build',
        ar_step_id: 'form-appearance',
        ar_activity_id: 'form-appearance-editor',
        ar_response: { headerText: 'Edited Header' },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-04-01T00:00:00Z',
      },
      {
        id: 'appearance-newer-created-older-updated',
        ar_project_id: 'proj-1',
        ar_phase_id: 'collection',
        ar_step_id: 'form-appearance',
        ar_activity_id: 'form-appearance-editor',
        ar_response: { headerText: 'Stale Header' },
        created_at: '2026-02-01T00:00:00Z',
        updated_at: '2026-02-01T00:00:00Z',
      },
    ];

    const result = await parseFormConfigRows(rows, 'proj-1');

    expect(result?.formBuilderQuestions?.[0]?.label).toBe('Published Question');
    expect(result?.includePreferNotToSay).toBe(false);
    expect(result?.headerText).toBe('Edited Header');
  });
});

