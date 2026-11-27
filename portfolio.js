const asset = async (file) => {
  const response = await fetch("assets/" + file);
  if (!response.ok) throw new Error("Demo data is unavailable.");
  return response.json();
};

function setUpFilters() {
  const filters = document.querySelector(".filters");
  const projects = document.querySelectorAll(".project");
  filters.hidden = false;
  filters.addEventListener("click", (event) => {
    const active = event.target.closest("button[data-filter]");
    if (!active) return;
    for (const button of filters.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button === active));
    }
    const filter = active.dataset.filter;
    for (const project of projects) {
      project.hidden = filter !== "all" && !project.dataset.tags.split(" ").includes(filter);
    }
  });
}

function inferTicket(model, text) {
  const tokens = text.toLowerCase().match(/[a-z0-9_]{2,}/g) || [];
  const terms = tokens.concat(tokens.slice(1).map((token, index) => tokens[index] + " " + token));
  const counts = new Map();
  for (const term of terms) {
    if (!Object.hasOwn(model.vocabulary, term)) continue;
    const index = model.vocabulary[term];
    counts.set(index, (counts.get(index) || 0) + 1);
  }
  if (!counts.size) return {route: "human-review", confidence: null};
  const features = Array.from(counts, ([index, count]) => [index, (1 + Math.log(count)) * model.idf[index]]);
  const norm = Math.sqrt(features.reduce((sum, [, value]) => sum + value * value, 0));
  const logits = model.weights.map((weights, index) => model.bias[index] + features.reduce(
    (sum, [feature, value]) => sum + (value / norm) * weights[feature], 0
  ));
  const highest = Math.max(...logits);
  const confidence = 1 / logits.reduce((sum, logit) => sum + Math.exp(logit - highest), 0);
  const route = confidence < model.threshold ? "human-review" : model.classes[logits.indexOf(highest)];
  return {route, confidence};
}

async function setUpClassifier() {
  const form = document.querySelector("#ticket-form");
  const input = document.querySelector("#ticket");
  const result = document.querySelector("#ticket-result");
  const submit = document.querySelector("#classify");
  const labels = {"account-access": "Account access", billing: "Billing", "software-bug": "Software bug",
    integrations: "Integrations", "feature-request": "Feature request", "human-review": "Human review"};
  try {
    const model = await asset("ticket-model.json");
    const classify = () => {
      const message = input.value.trim();
      if (!message) {
        result.textContent = "Enter a support message.";
        return;
      }
      const {route, confidence} = inferTicket(model, message);
      result.textContent = confidence === null ? labels[route] + " · no matching terms"
        : labels[route] + " · " + Math.round(confidence * 100) + "% model score";
    };
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      classify();
    });
    submit.disabled = false;
    classify();
  } catch {
    result.textContent = "The demo couldn’t load. View the project source to try it locally.";
  }
}

function drawForecast(canvas, points, series) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.scale(scale, scale);

  const inset = {left: 31, top: 6, right: 9, bottom: 20};
  const plotWidth = width - inset.left - inset.right;
  const plotHeight = height - inset.top - inset.bottom;
  const seriesValues = points.flatMap((reading) => [reading.actual_kwh, reading.forecast_kwh, reading.baseline_kwh]);
  const low = Math.floor(Math.min(...seriesValues) / 5) * 5;
  const high = Math.max(low + 5, Math.ceil(Math.max(...seriesValues) / 5) * 5);
  const x = (index) => inset.left + index * plotWidth / (points.length - 1);
  const y = (value) => inset.top + (high - value) * plotHeight / (high - low);
  const tickStep = Math.round((high - low) / 15) * 5 || 5;

  context.font = "11px system-ui";
  context.fillStyle = "#adc1cb";
  context.strokeStyle = "#3a4d59";
  context.lineWidth = 1;
  for (let tick = low; tick <= high; tick += tickStep) {
    const position = y(tick);
    context.fillText(String(tick), 2, position + 4);
    context.beginPath();
    context.moveTo(inset.left, position);
    context.lineTo(width - inset.right, position);
    context.stroke();
  }
  context.fillText("Hour 1", inset.left, height - 3);
  context.textAlign = "right";
  context.fillText("Hour " + points.length, width - inset.right, height - 3);

  for (const [key, color, dash] of [["actual_kwh", "#b5c8da", []], [series, "#d5fa82", [4, 3]]]) {
    context.strokeStyle = color;
    context.lineWidth = 1.9;
    context.setLineDash(dash);
    context.beginPath();
    points.forEach((reading, index) => {
      if (index === 0) context.moveTo(x(index), y(reading[key]));
      else context.lineTo(x(index), y(reading[key]));
    });
    context.stroke();
  }
}

async function setUpForecast() {
  const canvas = document.querySelector("#forecast-chart");
  const note = document.querySelector("#forecast-error");
  const buttons = document.querySelectorAll("[data-series]");
  let series = "forecast_kwh";
  for (const button of buttons) button.disabled = true;
  try {
    const report = await asset("energy-report.json");
    const update = () => {
      drawForecast(canvas, report.last_holdout_days, series);
      const ridgeSelected = series === "forecast_kwh";
      const label = ridgeSelected ? "Ridge" : "Weekly baseline";
      const error = report.metrics[ridgeSelected ? "ridge_mae_kwh" : "weekly_baseline_mae_kwh"];
      note.textContent = label + " mean absolute error · " + error.toFixed(2) + " kWh";
      canvas.setAttribute("aria-label", "Observed vs. " + label + " hourly electricity demand in kWh on the final two holdout days.");
    };
    for (const button of buttons) {
      button.disabled = false;
      button.addEventListener("click", () => {
        series = button.dataset.series;
        for (const option of buttons) option.setAttribute("aria-pressed", String(option === button));
        update();
      });
    }
    new ResizeObserver(() => drawForecast(canvas, report.last_holdout_days, series)).observe(canvas);
    update();
  } catch {
    note.textContent = "The chart couldn’t load. View the project source for the backtest.";
  }
}

setUpFilters();
setUpClassifier();
setUpForecast();
