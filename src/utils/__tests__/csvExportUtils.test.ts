import { describe, it, expect } from 'vitest';
import { convertStoriesToCSV } from '../story/csvExportUtils';
import { parseCSVRows, convertCSVToStories } from '../story/csvImportUtils';

describe('convertStoriesToCSV', () => {
  it('should convert stories to CSV format correctly', () => {
    const stories = [
      {
        id: 'story-1',
        date: '2026-05-18T13:00:00Z',
        title: 'Story 1',
        text: 'This is the first story text, it has a comma.',
        feeling: 'Happy',
        sliderResponses: [
          {
            question_id: 1,
            value: 80,
            left_label: 'Sad',
            right_label: 'Happy',
            question_text: 'How happy are you?'
          }
        ],
        triangleResponses: [
          {
            question_id: 1,
            question_text: 'Triangle 1',
            top_label: 'Top',
            bottom_left_label: 'Left',
            bottom_right_label: 'Right',
            x_position: 50,
            y_position: 50
          }
        ],
        participantResponses: [
          {
            question_id: 'q1',
            question_text: 'Gender',
            response: 'Female'
          }
        ],
        additional_comments: 'No comments'
      }
    ];

    const csv = convertStoriesToCSV(stories);
    expect(csv).toContain('ID,Date,Story Title,Story Text,Emotional Response');
    expect(csv).toContain('Gender');
    expect(csv).toContain('story-1');
    expect(csv).toContain('2026-05-18');
    expect(csv).toContain('"Story 1"');
    expect(csv).toContain('"This is the first story text, it has a comma."');
    expect(csv).toContain('Happy');
    expect(csv).toContain('80');
    expect(csv).toContain('"How happy are you?"');
    expect(csv).toContain('"Female"');
    expect(csv).toContain('"No comments"');
  });

  it('should handle stories with missing responses or elements', () => {
    const stories = [
      {
        id: 'story-2',
        date: '2026-05-18T13:00:00Z',
        title: null,
        text: '',
        feeling: '',
        sliderResponses: [],
        triangleResponses: [],
        participantResponses: [],
        additional_comments: ''
      }
    ];

    const csv = convertStoriesToCSV(stories);
    expect(csv).toContain('story-2');
  });

  it('round-trips multi-line stories, commas in participant headers, and neutralizes formulas', () => {
    const stories = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        date: '2026-05-18T13:00:00Z',
        title: '=HYPERLINK("http://evil.example","Click")',
        text: 'Line one\nLine two, with "quotes"',
        feeling: 'Hopeful, calm',
        sliderResponses: [{ question_id: 1, value: 42, left_label: 'L', right_label: 'R', question_text: 'Q1' }],
        triangleResponses: [{ question_id: 1, question_text: 'T1', top_label: 'T', bottom_left_label: 'BL', bottom_right_label: 'BR', x_position: 30, y_position: 70 }],
        participantResponses: [{ question_id: 'role', question_text: 'Role, Team', response: 'Design' }],
        additional_comments: 'Note line 1\nNote line 2',
      },
    ];

    const csv = convertStoriesToCSV(stories);
    expect(csv).toContain('"\'=HYPERLINK(""http://evil.example"",""Click"")"');
    expect(csv).toContain('"Role, Team"');

    const rows = parseCSVRows(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(rows[1].length);

    const header = rows[0].map((c) => c.trim());
    const rowObj: Record<string, unknown> = {};
    header.forEach((col, idx) => {
      rowObj[col] = rows[1][idx];
    });
    const [imported] = convertCSVToStories([rowObj]) as Array<{
      text: string;
      additional_comments: string;
      triangleResponses: Array<{ response_type: string; x_position: number }>;
    }>;
    expect(imported.text).toBe('Line one\nLine two, with "quotes"');
    expect(imported.additional_comments).toBe('Note line 1\nNote line 2');
    expect(imported.triangleResponses[0].response_type).toBe('answered');
    expect(imported.triangleResponses[0].x_position).toBe(30);

    // Non-numeric slider/triangle cells are skipped instead of producing NaN
    const [badNums] = convertCSVToStories([
      {
        ID: 'not-a-uuid',
        Date: '2026-05-18',
        'Story Title': 'Bad nums',
        'Story Text': 'Body',
        'Emotional Response': 'Calm',
        'Slider 1': 'N/A',
        'Triangle 1 X': 'bad',
        'Triangle 1 Y': '50',
      },
    ]) as Array<{ sliderResponses: unknown[]; triangleResponses: unknown[] }>;
    expect(badNums.sliderResponses).toEqual([]);
    expect(badNums.triangleResponses).toEqual([]);
  });

  it('round-trips 4th+ sliders and triangles without leaking them into participant responses', () => {
    const stories = [
      {
        id: '22222222-2222-2222-2222-222222222222',
        date: '2026-06-01T00:00:00Z',
        title: 'Four signifiers',
        text: 'Story body',
        feeling: 'Curious',
        sliderResponses: [1, 2, 3, 4].map((n) => ({
          question_id: n,
          value: n * 20,
          left_label: `L${n}`,
          right_label: `R${n}`,
          question_text: `Slider Q${n}`,
        })),
        triangleResponses: [1, 2, 3, 4].map((n) => ({
          question_id: n,
          question_text: `Tri Q${n}`,
          top_label: `T${n}`,
          bottom_left_label: `BL${n}`,
          bottom_right_label: `BR${n}`,
          x_position: 40 + n,
          y_position: 50 + n,
        })),
        participantResponses: [
          { question_id: 'role', question_text: 'Role', response: 'Ops' },
        ],
        additional_comments: '',
      },
    ];

    const csv = convertStoriesToCSV(stories);
    const rows = parseCSVRows(csv);
    expect(rows).toHaveLength(2);
    const header = rows[0].map((c) => c.trim());
    expect(header).toContain('Slider 4');
    expect(header).toContain('Triangle 4 X');

    const rowObj: Record<string, unknown> = {};
    header.forEach((col, idx) => {
      rowObj[col] = rows[1][idx];
    });
    const [imported] = convertCSVToStories([rowObj]) as Array<{
      sliderResponses: Array<{ question_id: number; value: number }>;
      triangleResponses: Array<{ question_id: number; x_position: number }>;
      participantResponses: Array<{ question_id: string }>;
    }>;

    expect(imported.sliderResponses).toHaveLength(4);
    expect(imported.sliderResponses[3]).toMatchObject({ question_id: 4, value: 80 });
    expect(imported.triangleResponses).toHaveLength(4);
    expect(imported.triangleResponses[3]).toMatchObject({ question_id: 4, x_position: 44 });
    expect(imported.participantResponses).toEqual([
      { question_id: 'role', question_text: 'Role', response: 'Ops' },
    ]);
  });

  it('handles sparse huge slider header indices without looping 1..N', () => {
    const [imported] = convertCSVToStories([
      {
        ID: 'not-a-uuid',
        Date: '2026-06-01',
        'Story Title': 'Sparse slider',
        'Story Text': 'Body',
        'Emotional Response': 'Calm',
        'Slider 999999999': '42',
      },
    ]) as Array<{ sliderResponses: Array<{ question_id: number; value: number }> }>;

    expect(imported.sliderResponses).toEqual([
      expect.objectContaining({ question_id: 999999999, value: 42 }),
    ]);
  });

  it('keeps slider and triangle answers in their question_id columns when a story skips earlier questions', () => {
    const csv = convertStoriesToCSV([
      {
        id: 'story-a',
        date: '2026-06-01T00:00:00Z',
        title: 'A',
        text: 'Body A',
        feeling: 'Calm',
        sliderResponses: [
          { question_id: 1, value: 10, left_label: 'L1', right_label: 'R1', question_text: 'S1' },
          { question_id: 2, value: 90, left_label: 'L2', right_label: 'R2', question_text: 'S2' },
        ],
        triangleResponses: [
          { question_id: 1, question_text: 'T1', top_label: 'T', bottom_left_label: 'BL', bottom_right_label: 'BR', x_position: 20, y_position: 40 },
          { question_id: 2, question_text: 'T2', top_label: 'T', bottom_left_label: 'BL', bottom_right_label: 'BR', x_position: 70, y_position: 80 },
        ],
      },
      {
        id: 'story-b',
        date: '2026-06-02T00:00:00Z',
        title: 'B',
        text: 'Body B',
        feeling: 'Calm',
        sliderResponses: [
          { question_id: 2, value: 55, left_label: 'L2', right_label: 'R2', question_text: 'S2' },
        ],
        triangleResponses: [
          { question_id: 2, question_text: 'T2', top_label: 'T', bottom_left_label: 'BL', bottom_right_label: 'BR', x_position: 65, y_position: 75 },
        ],
      },
    ]);

    const rows = parseCSVRows(csv);
    const header = rows[0].map((c) => c.trim());
    const idx = (name: string) => header.indexOf(name);
    const rowB = rows[2];

    expect(rowB[idx('Slider 1')]).toBe('');
    expect(rowB[idx('Slider 2')]).toBe('55');
    expect(rowB[idx('Triangle 1 X')]).toBe('');
    expect(rowB[idx('Triangle 2 X')]).toBe('65');
  });
});
