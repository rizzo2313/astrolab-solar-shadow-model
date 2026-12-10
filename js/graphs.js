// One shadow-length chart. The cursor is an HTML line so it does not fight Chart.js tooltips.

import { DATES } from "./config.js";
import { NOON_MINUTE, WINDOW_END, WINDOW_START, formatClock } from "./time.js";

const ChartApi = () => globalThis.Chart;
const NOON_START = 11 * 60 + 40;
const NOON_END = 12 * 60 + 10;

function rgba(hex, alpha) {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function seriesPoints(series, min, max) {
  return series
    .filter((sample) => sample.minutes >= min && sample.minutes <= max)
    .map((sample) => ({
      x: sample.minutes,
      y: sample.missing || !sample.shadow.defined ? null : sample.shadow.length
    }));
}

function shortestPoints(series, min, max) {
  const present = series.filter((sample) => (
    sample.minutes >= min && sample.minutes <= max && !sample.missing && sample.shadow.defined
  ));
  if (!present.length) return [];
  const minimum = Math.min(...present.map((sample) => sample.shadow.length));
  return present
    .filter((sample) => Math.abs(sample.shadow.length - minimum) <= 1e-8)
    .map((sample) => ({ x: sample.minutes, y: sample.shadow.length }));
}

const noonLine = {
  id: "noonLine",
  afterDraw(chart) {
    const scale = chart.scales.x;
    if (!scale || scale.min > NOON_MINUTE || scale.max < NOON_MINUTE) return;
    const x = scale.getPixelForValue(NOON_MINUTE);
    const { top, bottom } = chart.chartArea;
    const context = chart.ctx;
    context.save();
    context.beginPath();
    context.setLineDash([3, 5]);
    context.strokeStyle = "rgba(236, 231, 220, 0.45)";
    context.lineWidth = 1;
    context.moveTo(x, top);
    context.lineTo(x, bottom);
    context.stroke();
    context.restore();
  }
};

function axisTitle(text) {
  return { display: true, text, color: "#9aa3b2", font: { size: 12, weight: 450 } };
}

function chartOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: "nearest", intersect: false, axis: "x" },
    plugins: {
      legend: {
        labels: {
          color: "#d9d3c7",
          boxWidth: 18,
          boxHeight: 2,
          filter(item, data) {
            return !data.datasets[item.datasetIndex].shortMark;
          }
        }
      },
      tooltip: {
        backgroundColor: "#141a24",
        borderColor: "rgba(255, 255, 255, 0.12)",
        borderWidth: 1,
        titleColor: "#f4f2ec",
        bodyColor: "#d9d3c7",
        displayColors: true,
        filter(item) {
          return !item.dataset.shortMark && item.parsed.y != null;
        },
        callbacks: {
          title(items) {
            return `${formatClock(items[0].parsed.x)} PST`;
          },
          label(item) {
            return `${item.dataset.label}: ${item.parsed.y.toFixed(3)} m`;
          }
        }
      }
    },
    scales: {
      x: {
        type: "linear",
        min: WINDOW_START,
        max: WINDOW_END,
        ticks: {
          color: "#8b95a6",
          maxTicksLimit: 8,
          callback: (value) => formatClock(value)
        },
        grid: { color: "rgba(255, 255, 255, 0.05)" },
        border: { display: false },
        title: axisTitle("Time (PST)")
      },
      y: {
        ticks: {
          color: "#8b95a6",
          callback: (value) => Number(value).toFixed(2)
        },
        grid: { color: "rgba(255, 255, 255, 0.05)" },
        border: { display: false },
        title: axisTitle("Shadow length (m)")
      }
    }
  };
}

function datasetsFor(dataset, min, max) {
  const lines = DATES.map((date) => ({
    label: date.label,
    data: seriesPoints(dataset.series[date.id], min, max),
    borderColor: date.color,
    backgroundColor: date.color,
    pointRadius: 0,
    pointHoverRadius: 5,
    pointHitRadius: 14,
    borderWidth: 1.6,
    spanGaps: false,
    tension: 0
  }));
  const marks = DATES.map((date) => ({
    label: `${date.label} shortest`,
    data: shortestPoints(dataset.series[date.id], min, max),
    shortMark: true,
    showLine: false,
    pointStyle: "circle",
    pointRadius: 4.5,
    pointHoverRadius: 6,
    pointBackgroundColor: date.color,
    pointBorderColor: "#0c1017",
    pointBorderWidth: 2
  }));
  return [...lines, ...marks];
}

function finiteYs(points) {
  return points.map((point) => point.y).filter((value) => Number.isFinite(value));
}

export function createGraphs(canvas, cursor, onSeek) {
  const Chart = ChartApi();
  if (!Chart) throw new Error("Chart.js did not load.");
  Chart.defaults.font.family = "Inter, sans-serif";
  Chart.defaults.color = "#8b95a6";

  const chart = new Chart(canvas, {
    type: "line",
    data: { datasets: [] },
    options: chartOptions(),
    plugins: [noonLine]
  });

  canvas.addEventListener("click", (event) => {
    const rectangle = canvas.getBoundingClientRect();
    const minutes = chart.scales.x.getValueForPixel(event.clientX - rectangle.left);
    if (!Number.isFinite(minutes)) return;
    onSeek(minutes);
  });

  function placeCursor(minutes) {
    const scale = chart.scales?.x;
    const area = chart.chartArea;
    if (!scale || !area || minutes < scale.min || minutes > scale.max) {
      cursor.hidden = true;
      return;
    }
    cursor.hidden = false;
    cursor.style.left = `${scale.getPixelForValue(minutes)}px`;
    cursor.style.top = `${area.top}px`;
    cursor.style.height = `${area.bottom - area.top}px`;
  }

  function update(dataset, range) {
    const noon = range === "noon";
    const min = noon ? NOON_START : WINDOW_START;
    const max = noon ? NOON_END : WINDOW_END;
    chart.data.datasets = datasetsFor(dataset, min, max);
    chart.options.scales.x.min = min;
    chart.options.scales.x.max = max;
    const ys = finiteYs(chart.data.datasets.flatMap((series) => series.data));
    if (ys.length) {
      const low = Math.min(...ys);
      const high = Math.max(...ys);
      const pad = Math.max(0.02, (high - low) * 0.22);
      chart.options.scales.y.min = Math.max(0, low - pad);
      chart.options.scales.y.max = high + pad;
    } else {
      chart.options.scales.y.min = 0;
      chart.options.scales.y.max = 1;
    }
    chart.update();
  }

  return { update, syncCursor: placeCursor };
}
