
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

  // Compute dynamic slider/triangle column counts (min 3 for backward compatibility)
  let sliderCount = 3;
  let triangleCount = 3;
  for (const story of stories) {
    if (Array.isArray(story.sliderResponses)) {
      sliderCount = Math.max(sliderCount, story.sliderResponses.length);
    }
    if (Array.isArray(story.triangleResponses)) {
      triangleCount = Math.max(triangleCount, story.triangleResponses.length);
    }
  }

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
      const sortedResponses = [...story.sliderResponses].sort((a: unknown, b: unknown) => {
        const aVal = (a as Record<string, unknown>).question_id as number;
        const bVal = (b as Record<string, unknown>).question_id as number;
        return aVal - bVal;
      });

      for (let i = 0; i < Math.min(sortedResponses.length, sliderCount); i++) {
        sliderValues[i] = sortedResponses[i].value;
        sliderLeftLabels[i] = sortedResponses[i].left_label || "";
        sliderRightLabels[i] = sortedResponses[i].right_label || "";
        sliderTexts[i] = sortedResponses[i].question_text || `Slider Question ${i + 1}`;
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
      const sortedTriangles = [...story.triangleResponses].sort((a: unknown, b: unknown) => {
        const aVal = (a as Record<string, unknown>).question_id as number;
        const bVal = (b as Record<string, unknown>).question_id as number;
        return aVal - bVal;
      });

      for (let i = 0; i < Math.min(sortedTriangles.length, triangleCount); i++) {
        const t = sortedTriangles[i];
        triangleData[i].question = t.question_text || `Triangle Question ${i + 1}`;
        triangleData[i].topLabel = t.top_label || "";
        triangleData[i].bottomLeftLabel = t.bottom_left_label || "";
        triangleData[i].bottomRightLabel = t.bottom_right_label || "";
        triangleData[i].x = t.x_position;
        triangleData[i].y = t.y_position;

        if (t.x_position !== null && t.y_position !== null) {
          const barycentric = calculateBarycentric(t.x_position, t.y_position);
          triangleData[i].topPct = barycentric.top;
          triangleData[i].bottomLeftPct = barycentric.bottomLeft;
          triangleData[i].bottomRightPct = barycentric.bottomRight;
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
