import { Story } from "@/types/story";
import { calculateBarycentric, downloadCSV, formatCsvCell } from "./csvExportUtils";
import { exportSvgChart } from "./chartExportUtils";

export const exportTriangleSummaryCSV = (stories: Story[]) => {
    // Group by question
    const questionMap = new Map<string, {
        text: string;
        topLabel: string;
        bottomLeftLabel: string;
        bottomRightLabel: string;
        count: number;
        sumTop: number;
        sumBottomLeft: number;
        sumBottomRight: number;
    }>();

    stories.forEach(story => {
        if (story.triangleResponses) {
            story.triangleResponses.forEach(resp => {
                const key = String(resp.question_id);
                if (!questionMap.has(key)) {
                    questionMap.set(key, {
                        text: resp.question_text || "Unknown Question",
                        topLabel: resp.top_label || "Top",
                        bottomLeftLabel: resp.bottom_left_label || "Bottom Left",
                        bottomRightLabel: resp.bottom_right_label || "Bottom Right",
                        count: 0,
                        sumTop: 0,
                        sumBottomLeft: 0,
                        sumBottomRight: 0
                    });
                }

                const stats = questionMap.get(key)!;
                if (resp.x_position !== null && resp.y_position !== null) {
                    const bary = calculateBarycentric(resp.x_position, resp.y_position);
                    stats.count++;
                    stats.sumTop += bary.top;
                    stats.sumBottomLeft += bary.bottomLeft;
                    stats.sumBottomRight += bary.bottomRight;
                }
            });
        }
    });

    const header = [
        "Question ID",
        "Question Text",
        "Top Label",
        "Bottom Left Label",
        "Bottom Right Label",
        "Response Count",
        "Avg Top %",
        "Avg Bottom Left %",
        "Avg Bottom Right %"
    ];

    const rows = Array.from(questionMap.entries()).map(([id, stats]) => {
        return [
            id,
            formatCsvCell(stats.text, true),
            formatCsvCell(stats.topLabel, true),
            formatCsvCell(stats.bottomLeftLabel, true),
            formatCsvCell(stats.bottomRightLabel, true),
            stats.count,
            stats.count > 0 ? (stats.sumTop / stats.count).toFixed(2) : 0,
            stats.count > 0 ? (stats.sumBottomLeft / stats.count).toFixed(2) : 0,
            stats.count > 0 ? (stats.sumBottomRight / stats.count).toFixed(2) : 0
        ].join(",");
    });

    const csvContent = [header.join(","), ...rows].join("\n");
    downloadCSV(csvContent, "triangle_summary.csv");
};

export const exportTriangleRawDataCSV = (stories: Story[]) => {
    const header = [
        "Story ID",
        "Date",
        "Question ID",
        "Question Text",
        "Top Label",
        "Bottom Left Label",
        "Bottom Right Label",
        "X Position",
        "Y Position",
        "Top %",
        "Bottom Left %",
        "Bottom Right %"
    ];

    const rows: string[] = [];

    stories.forEach(story => {
        if (story.triangleResponses) {
            story.triangleResponses.forEach(resp => {
                let topPct = "", bottomLeftPct = "", bottomRightPct = "";
                if (resp.x_position !== null && resp.y_position !== null) {
                    const bary = calculateBarycentric(resp.x_position, resp.y_position);
                    topPct = bary.top.toString();
                    bottomLeftPct = bary.bottomLeft.toString();
                    bottomRightPct = bary.bottomRight.toString();
                }

                rows.push([
                    story.id,
                    story.date ? new Date(story.date).toISOString().split('T')[0] : "",
                    resp.question_id,
                    formatCsvCell(resp.question_text || "", true),
                    formatCsvCell(resp.top_label || "", true),
                    formatCsvCell(resp.bottom_left_label || "", true),
                    formatCsvCell(resp.bottom_right_label || "", true),
                    resp.x_position ?? "",
                    resp.y_position ?? "",
                    topPct,
                    bottomLeftPct,
                    bottomRightPct
                ].join(","));
            });
        }
    });

    const csvContent = [header.join(","), ...rows].join("\n");
    downloadCSV(csvContent, "triangle_raw_data.csv");
};

export const exportTriangleChartPNG = (svgElement: SVGSVGElement, fileName: string = "triangle_chart.png") => {
    exportSvgChart(svgElement, fileName, "png", { width: 600, height: 520 });
};

export const exportTriangleChartSVG = (svgElement: SVGSVGElement, fileName: string = "triangle_chart.svg") => {
    exportSvgChart(svgElement, fileName, "svg", { width: 600, height: 520 });
};
