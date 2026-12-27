import { Story, SliderResponse } from "@/types/story";
import { downloadCSV, formatCsvCell } from "./csvExportUtils";
import { exportSvgChart } from "./chartExportUtils";

export const exportSliderSummaryCSV = (
    stories: Story[],
    xAxisQuestionId: number | string,
    yAxisQuestionId: number | string,
    xAxisLabel: string,
    yAxisLabel: string
) => {
    let count = 0;
    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumX2 = 0;
    let sumY2 = 0;

    // Calculate stats
    stories.forEach(story => {
        let xResp: SliderResponse | undefined;
        let yResp: SliderResponse | undefined;
        if (story.sliderResponses) {
            for (let i = 0; i < story.sliderResponses.length; i++) {
                const r = story.sliderResponses[i];
                if (String(r.question_id) === String(xAxisQuestionId)) xResp = r;
                else if (String(r.question_id) === String(yAxisQuestionId)) yResp = r;
                if (xResp && yResp) break;
            }
        }

        if (
            xResp &&
            yResp &&
            xResp.response_type !== "skipped" &&
            yResp.response_type !== "skipped" &&
            xResp.value != null &&
            yResp.value != null
        ) {
            const x = xResp.value;
            const y = yResp.value;
            count++;
            sumX += x;
            sumY += y;
            sumXY += x * y;
            sumX2 += x * x;
            sumY2 += y * y;
        }
    });

    const avgX = count > 0 ? sumX / count : 0;
    const avgY = count > 0 ? sumY / count : 0;

    // Correlation
    let correlation = 0;
    if (count > 1) {
        const numerator = count * sumXY - sumX * sumY;
        const denominator = Math.sqrt((count * sumX2 - sumX * sumX) * (count * sumY2 - sumY * sumY));
        if (denominator !== 0) {
            correlation = numerator / denominator;
        }
    }

    const header = [
        "X-Axis Question ID",
        "X-Axis Label",
        "Y-Axis Question ID",
        "Y-Axis Label",
        "Total Responses",
        "Average X Value",
        "Average Y Value",
        "Correlation Coefficient"
    ];

    const row = [
        xAxisQuestionId,
        formatCsvCell(xAxisLabel, true),
        yAxisQuestionId,
        formatCsvCell(yAxisLabel, true),
        count,
        avgX.toFixed(2),
        avgY.toFixed(2),
        correlation.toFixed(4)
    ];

    const csvContent = [header.join(","), row.join(",")].join("\n");
    downloadCSV(csvContent, "slider_comparison_summary.csv");
};

export const exportSliderRawDataCSV = (
    stories: Story[],
    xAxisQuestionId: number | string,
    yAxisQuestionId: number | string,
    xAxisLabel: string,
    yAxisLabel: string
) => {
    const header = [
        "Story ID",
        "Date",
        "X-Axis Question ID",
        "X-Axis Label",
        "X Value",
        "Y-Axis Question ID",
        "Y-Axis Label",
        "Y Value"
    ];

    const rows: string[] = [];

    stories.forEach(story => {
        let xResp: SliderResponse | undefined;
        let yResp: SliderResponse | undefined;
        if (story.sliderResponses) {
            for (let i = 0; i < story.sliderResponses.length; i++) {
                const r = story.sliderResponses[i];
                if (String(r.question_id) === String(xAxisQuestionId)) xResp = r;
                else if (String(r.question_id) === String(yAxisQuestionId)) yResp = r;
                if (xResp && yResp) break;
            }
        }

        if (
            xResp &&
            yResp &&
            xResp.response_type !== "skipped" &&
            yResp.response_type !== "skipped" &&
            xResp.value != null &&
            yResp.value != null
        ) {
            rows.push([
                story.id,
                story.date ? new Date(story.date).toISOString().split('T')[0] : "",
                xAxisQuestionId,
                formatCsvCell(xAxisLabel, true),
                xResp.value,
                yAxisQuestionId,
                formatCsvCell(yAxisLabel, true),
                yResp.value
            ].join(","));
        }
    });

    const csvContent = [header.join(","), ...rows].join("\n");
    downloadCSV(csvContent, "slider_comparison_raw_data.csv");
};

export const exportSliderChartPNG = (element: HTMLElement | SVGSVGElement, fileName: string = "slider_comparison_chart.png") => {
    exportSvgChart(element, fileName, "png", { width: 800, height: 600 });
};

export const exportSliderChartSVG = (element: HTMLElement | SVGSVGElement, fileName: string = "slider_comparison_chart.svg") => {
    exportSvgChart(element, fileName, "svg", { width: 800, height: 600 });
};
