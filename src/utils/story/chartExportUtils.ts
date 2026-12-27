import { debugError } from "@/utils/debugLogger";

const EXPORTED_CSS_VARS = [
  "--foreground",
  "--muted-foreground",
  "--primary",
  "--primary-foreground",
  "--border",
  "--card",
  "--background",
  "--chart-neutral",
  "--chart-positive",
  "--chart-negative",
] as const;

function triggerDownload(href: string, fileName: string, revoke?: () => void): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  revoke?.();
}

export function exportSvgChart(
  element: HTMLElement | SVGSVGElement,
  fileName: string,
  format: "png" | "svg",
  defaults: { width: number; height: number }
): void {
  const svgElement = element instanceof SVGSVGElement ? element : element.querySelector("svg");
  if (!svgElement) {
    debugError("No SVG element found for export");
    return;
  }

  let svgString = new XMLSerializer().serializeToString(svgElement);
  if (!svgString.includes('xmlns="http://www.w3.org/2000/svg"')) {
    svgString = svgString.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  const computedStyle = getComputedStyle(document.documentElement);
  const vars = EXPORTED_CSS_VARS.map((v) => `${v}: ${computedStyle.getPropertyValue(v).trim()};`).join(" ");
  const styleBlock = `<style>:root { ${vars} } text { font-family: sans-serif; }</style>`;
  const svgTagEnd = svgString.indexOf(">") + 1;
  svgString = svgString.slice(0, svgTagEnd) + styleBlock + svgString.slice(svgTagEnd);

  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  if (format === "svg") {
    triggerDownload(url, fileName, () => URL.revokeObjectURL(url));
    return;
  }

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const img = new Image();
  const width =
    parseInt(svgElement.getAttribute("width") || "0", 10) ||
    svgElement.getBoundingClientRect().width ||
    defaults.width;
  const height =
    parseInt(svgElement.getAttribute("height") || "0", 10) ||
    svgElement.getBoundingClientRect().height ||
    defaults.height;

  canvas.width = width;
  canvas.height = height;
  img.onload = () => {
    if (ctx) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0);
      triggerDownload(canvas.toDataURL("image/png"), fileName);
    }
    URL.revokeObjectURL(url);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}
