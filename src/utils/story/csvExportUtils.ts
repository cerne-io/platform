
import { formatDateYYYYMMDD } from './formattingUtils';

const FORMULA_PREFIX_RE = /^[\t\r ]*[=+\-@]/;

function neutralizeFormula(value: string): string {
  return FORMULA_PREFIX_RE.test(value) ? `'${value}` : value;
}

export function formatCsvCell(value: unknown, alwaysQuote: boolean = false): string {
  if (value === null || value === undefined) return '';
  const safe = neutralizeFormula(String(value));
  if (alwaysQuote || safe.includes('"') || safe.includes(',') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

// Convert stories to CSV format
export const convertStoriesToCSV = (stories: Record<string, unknown>[]) => {
  // First, collect all unique participant question IDs across all stories
  const participantQuestionMap = new Map<string, string>();

  stories.forEach(story => {
    if (story.participantResponses && Array.isArray(story.participantResponses) && story.participantResponses.length > 0) {
      story.participantResponses.forEach((resp: unknown) => {
        const r = resp as { question_id: string; question_text: string };
        if (!participantQuestionMap.has(r.question_id)) {
          participantQuestionMap.set(r.question_id, r.question_text);
        }
      });
    }
  });

  // Convert to array of question IDs and texts
  const participantQuestions = Array.from(participantQuestionMap.entries()).map(([id, text]) => ({
    id,
    text
  }));

  // Collect unique slider/triangle question IDs so missing answers stay in the right column
  const sliderIdSet = new Set<number>();
  const triangleIdSet = new Set<number>();
  for (const story of stories) {
    if (Array.isArray(story.sliderResponses)) {
      for (const r of story.sliderResponses) {
        const qId = Number((r as Record<string, unknown>).question_id);
        if (Number.isFinite(qId)) sliderIdSet.add(qId);
      }
    }
    if (Array.isArray(story.triangleResponses)) {
      for (const r of story.triangleResponses) {
        const qId = Number((r as Record<string, unknown>).question_id);
        if (Number.isFinite(qId)) triangleIdSet.add(qId);
      }
    }
  }
  const sliderQuestionIds = Array.from(sliderIdSet).sort((a, b) => a - b);
  const triangleQuestionIds = Array.from(triangleIdSet).sort((a, b) => a - b);
  const sliderColIndex = new Map(sliderQuestionIds.map((id, idx) => [id, idx]));
  const triangleColIndex = new Map(triangleQuestionIds.map((id, idx) => [id, idx]));

  // Compute dynamic slider/triangle column counts (min 3 for backward compatibility)
  const sliderCount = Math.max(3, sliderQuestionIds.length);
  const triangleCount = Math.max(3, triangleQuestionIds.length);

  // Define CSV header with participant question columns and slider labels
  const csvHeader = [
    'ID',
    'Date',
    'Story Title',
    'Story Text',
    'Emotional Response',
  ];

  for (let i = 1; i <= sliderCount; i++) {
    csvHeader.push(
      `Slider ${i}`,
      `Slider ${i} Question Text`,
      `Slider ${i} Left Label`,
      `Slider ${i} Right Label`
    );
  }

  for (let i = 1; i <= triangleCount; i++) {
    csvHeader.push(
      `Triangle ${i}`,
      `Triangle ${i} Top Label`,
      `Triangle ${i} Bottom Left Label`,
      `Triangle ${i} Bottom Right Label`,
      `Triangle ${i} X`,
      `Triangle ${i} Y`,
      `Triangle ${i} Top %`,
      `Triangle ${i} Bottom Left %`,
      `Triangle ${i} Bottom Right %`
    );
  }

  // Add participant question columns to header
  participantQuestions.forEach(question => {
    csvHeader.push(formatCsvCell(question.text));
  });

  // Add Additional Comments as the last column
  csvHeader.push('Additional Comments');

  // Helper to calculate barycentric coordinates
  const calculateBarycentric = (x: number, y: number) => {
    // Based on TrianglePicker geometry:
    // Top (A) = (50, 0)
    // Bottom Left (B) = (0, 100)
    // Bottom Right (C) = (100, 100)

    // Formulas derived from geometry:
    const topPct = 100 * (1 - y / 100);
    const bottomLeftPct = 100 * (y / 200 - x / 100 + 0.5);
    const bottomRightPct = 100 * (x / 100 - 0.5 + y / 200);

    return {
      top: Math.max(0, Math.round(topPct)),
      bottomLeft: Math.max(0, Math.round(bottomLeftPct)),
      bottomRight: Math.max(0, Math.round(bottomRightPct))
    };
  };

  // Format data rows
  const csvRows = stories.map(story => {
    // Extract slider values and labels
    const sliderValues: Array<number | null> = Array(sliderCount).fill(null);
    const sliderLeftLabels: string[] = Array(sliderCount).fill("");
    const sliderRightLabels: string[] = Array(sliderCount).fill("");
    const sliderTexts: string[] = Array(sliderCount).fill("");

    if (story.sliderResponses && Array.isArray(story.sliderResponses) && story.sliderResponses.length > 0) {
      for (const raw of story.sliderResponses) {
        const s = raw as Record<string, unknown>;
        const colIdx = sliderColIndex.get(Number(s.question_id));
        if (colIdx === undefined) continue;
        sliderValues[colIdx] = s.value as number | null;
        sliderLeftLabels[colIdx] = (s.left_label as string) || "";
        sliderRightLabels[colIdx] = (s.right_label as string) || "";
        sliderTexts[colIdx] = (s.question_text as string) || `Slider Question ${colIdx + 1}`;
      }
    }

    // Extract triangle values and labels
    const triangleData = Array(triangleCount).fill(null).map(() => ({
      question: "",
      topLabel: "",
      bottomLeftLabel: "",
      bottomRightLabel: "",
      x: null as number | null,
      y: null as number | null,
      topPct: null as number | null,
      bottomLeftPct: null as number | null,
      bottomRightPct: null as number | null
    }));

    if (story.triangleResponses && Array.isArray(story.triangleResponses) && story.triangleResponses.length > 0) {
      for (const raw of story.triangleResponses) {
        const t = raw as Record<string, unknown>;
        const colIdx = triangleColIndex.get(Number(t.question_id));
        if (colIdx === undefined) continue;
        const x = t.x_position as number | null;
        const y = t.y_position as number | null;
        triangleData[colIdx].question = (t.question_text as string) || `Triangle Question ${colIdx + 1}`;
        triangleData[colIdx].topLabel = (t.top_label as string) || "";
        triangleData[colIdx].bottomLeftLabel = (t.bottom_left_label as string) || "";
        triangleData[colIdx].bottomRightLabel = (t.bottom_right_label as string) || "";
        triangleData[colIdx].x = x;
        triangleData[colIdx].y = y;

        if (x !== null && y !== null) {
          const barycentric = calculateBarycentric(x, y);
          triangleData[colIdx].topPct = barycentric.top;
          triangleData[colIdx].bottomLeftPct = barycentric.bottomLeft;
          triangleData[colIdx].bottomRightPct = barycentric.bottomRight;
        }
      }
    }

    // Create a map of participant responses for this story
    const participantResponseMap = new Map<string, string>();
    if (story.participantResponses && Array.isArray(story.participantResponses) && story.participantResponses.length > 0) {
      story.participantResponses.forEach((resp: unknown) => {
        const r = resp as { question_id: string; response: string };
        participantResponseMap.set(r.question_id, r.response);
      });
    }

    // Start with the basic story data
    const rowData: Array<string | number> = [
      formatCsvCell(story.id),
      formatCsvCell(formatDateYYYYMMDD(story.date as string)),
      formatCsvCell((story.title as string) || '', true),
      formatCsvCell((story.text as string) || '', true),
      formatCsvCell((story.feeling as string) || '', Boolean(story.feeling)),
    ];

    for (let i = 0; i < sliderCount; i++) {
      rowData.push(
        sliderValues[i] !== null ? sliderValues[i]! : '',
        formatCsvCell(sliderTexts[i], true),
        formatCsvCell(sliderLeftLabels[i], true),
        formatCsvCell(sliderRightLabels[i], true)
      );
    }

    for (let i = 0; i < triangleCount; i++) {
      rowData.push(
        formatCsvCell(triangleData[i].question, true),
        formatCsvCell(triangleData[i].topLabel, true),
        formatCsvCell(triangleData[i].bottomLeftLabel, true),
        formatCsvCell(triangleData[i].bottomRightLabel, true),
        triangleData[i].x !== null ? triangleData[i].x! : '',
        triangleData[i].y !== null ? triangleData[i].y! : '',
        triangleData[i].topPct !== null ? triangleData[i].topPct! : '',
        triangleData[i].bottomLeftPct !== null ? triangleData[i].bottomLeftPct! : '',
        triangleData[i].bottomRightPct !== null ? triangleData[i].bottomRightPct! : ''
      );
    }

    // Add participant responses in the same order as the header
    participantQuestions.forEach(question => {
      const response = participantResponseMap.get(question.id) || '';
      rowData.push(formatCsvCell(response, true));
    });

    // Add additional comments at the end
    rowData.push(story.additional_comments ? formatCsvCell(story.additional_comments as string, true) : '');

    return rowData;
  });

  // Combine header and rows
  // Optimization: Replacing the spread operator `[csvHeader, ...csvRows]` 
  // with a standard for loop prevents 'Maximum call stack size exceeded' 
  // errors on huge CSV exports and avoids creating intermediate O(N) arrays.
  let result = csvHeader.join(',') + '\n';
  const rowsLen = csvRows.length;
  for (let i = 0; i < rowsLen; i++) {
    result += csvRows[i].join(',') + (i === rowsLen - 1 ? '' : '\n');
  }
  return result;
};

// Download CSV file
export const downloadCSV = (csvContent: string, fileName: string) => {
  // Add UTF-8 BOM to ensure Excel opens the file with the correct encoding
  const BOM = "\uFEFF";
  const csvContentWithBOM = BOM + csvContent;

  // Create blob with the CSV content
  const blob = new Blob([csvContentWithBOM], { type: 'text/csv;charset=utf-8;' });

  // Create object URL for the blob
  const url = URL.createObjectURL(blob);

  // Create download link
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', fileName);
  link.style.visibility = 'hidden';

  // Add link to document, click it, and remove it
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Clean up by revoking the object URL
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 100);
};
