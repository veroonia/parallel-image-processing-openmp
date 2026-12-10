const byId = (id) => document.getElementById(id);
const fileInput = byId("file");
const dropZone = byId("drop-zone");
const run = byId("run");
const sample = byId("sample");
const preview = byId("preview");
const results = byId("results");
const errorMessage = byId("error");
const steps = new Map(
    [...document.querySelectorAll("[data-step]")].map((step) => [step.dataset.step, step]),
);
const labels = {
    gaussian_sequential: "Gaussian blur · Sequential",
    gaussian_parallel: "Gaussian blur · OpenMP (8 requested threads)",
    sobel_sequential: "Sobel edges · Sequential",
    sobel_parallel: "Sobel edges · OpenMP (8 requested threads)",
};

let selectedFile;
let previewUrl;
let csvUrl;
let busy = false;
let activeStep;
const chart = byId("speedup-chart");
const series = [
    { key: "gaussian", label: "Gaussian", color: "#496914", dash: [] },
    { key: "sobel", label: "Sobel", color: "#895082", dash: [6, 4] },
];
let chartRows = [];

function setStep(key, status) {
    const step = steps.get(key);
    step.dataset.status = status;
    const label = { waiting: "Waiting", active: "Running", done: "Done", error: "Failed" };
    step.querySelector(".state").textContent = label[status];
    if (status !== "waiting") {
        byId("announcement").textContent = `${step.querySelector("strong").textContent} · ${label[status]}`;
    }
}

function resetResults() {
    results.hidden = true;
    if (csvUrl) URL.revokeObjectURL(csvUrl);
    csvUrl = undefined;
    byId("image-results").replaceChildren();
    byId("timings").replaceChildren();
    byId("fastest-configurations").replaceChildren();
    chartRows = [];
    errorMessage.hidden = true;
    for (const key of steps.keys()) setStep(key, "waiting");
    activeStep = undefined;
    byId("announcement").textContent = "";
}

function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
    if (activeStep) setStep(activeStep, "error");
}

function selectImage(file) {
    resetResults();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    preview.removeAttribute("src");
    selectedFile = undefined;
    preview.hidden = true;
    byId("drop-copy").hidden = false;
    byId("file-name").hidden = true;
    run.disabled = true;

    if (!file.size || file.size > 12 * 1024 * 1024) {
        showError("Choose an image larger than 0 bytes and up to 12 MB.");
        return;
    }
    if (file.type && !file.type.startsWith("image/")) {
        showError("Choose an image file.");
        return;
    }

    selectedFile = file;
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.hidden = false;
    byId("drop-copy").hidden = true;
    byId("file-name").textContent = file.name;
    byId("file-name").hidden = false;
    run.disabled = false;
}

function setBusy(value) {
    busy = value;
    fileInput.disabled = value;
    sample.disabled = value;
    run.disabled = value || !selectedFile;
}

function drawSpeedupChart() {
    if (!chartRows.length || !chart.clientWidth) return;

    const width = chart.clientWidth;
    const height = chart.clientHeight;
    const density = window.devicePixelRatio || 1;
    chart.width = Math.round(width * density);
    chart.height = Math.round(height * density);
    const ctx = chart.getContext("2d");
    ctx.scale(density, density);
    ctx.font = "13px system-ui";

    const left = 44;
    const right = width - 46;
    const top = 18;
    const bottom = height - 53;
    const threads = [...new Set(chartRows.map((row) => Number(row.threads)))].sort((a, b) => a - b);
    const maxSpeedup = Math.max(1.25, ...chartRows.map((row) => Number(row.speedup)));
    const ceiling = Math.ceil(maxSpeedup * 2) / 2;
    const x = (threadsRequested) => left + (right - left) *
        (threadsRequested - threads[0]) / Math.max(1, threads.at(-1) - threads[0]);
    const y = (speedup) => bottom - (bottom - top) * speedup / ceiling;

    function rule(speedup, color, dash = []) {
        ctx.strokeStyle = color;
        ctx.setLineDash(dash);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(left, y(speedup));
        ctx.lineTo(right, y(speedup));
        ctx.stroke();
    }

    ctx.fillStyle = "#575b51";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let tick = 0; tick <= 4; tick++) {
        const value = tick * ceiling / 4;
        rule(value, "#dedfd6");
        ctx.fillText(`${Number(value.toFixed(2))}×`, left - 7, y(value));
    }
    rule(1, "#575b51", [4, 4]);
    ctx.textAlign = "left";
    ctx.fillText("1×", right + 7, y(1));
    ctx.textAlign = "center";
    for (const count of threads) ctx.fillText(count, x(count), bottom + 15);
    ctx.fillText("OpenMP threads requested", (left + right) / 2, height - 12);

    for (const { key, color, dash } of series) {
        const points = chartRows.filter((row) => row.filter === key)
            .sort((a, b) => Number(a.threads) - Number(b.threads));
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash(dash);
        ctx.beginPath();
        points.forEach((row, index) => {
            const pointX = x(Number(row.threads));
            const pointY = y(Number(row.speedup));
            if (index === 0) ctx.moveTo(pointX, pointY);
            else ctx.lineTo(pointX, pointY);
        });
        ctx.stroke();
        for (const row of points) {
            const pointX = x(Number(row.threads));
            const pointY = y(Number(row.speedup));
            if (key === "gaussian") {
                ctx.beginPath();
                ctx.arc(pointX, pointY, 4, 0, 2 * Math.PI);
                ctx.fill();
            } else {
                ctx.fillRect(pointX - 4, pointY - 4, 8, 8);
            }
        }
    }
}

new ResizeObserver(drawSpeedupChart).observe(chart);

function showSpeedupChart(rows) {
    chartRows = rows;
    for (const { key, label, color } of series) {
        const [fastest] = rows.filter((row) => row.filter === key)
            .sort((a, b) => Number(a.parallel_ms) - Number(b.parallel_ms));
        if (!fastest) continue;
        const item = document.createElement("li");
        item.dataset.filter = key;
        item.style.setProperty("--series-color", color);
        item.textContent = `${label} fastest · ${fastest.threads} requested ${fastest.threads === "1" ? "thread" : "threads"} · ${Number(fastest.speedup).toFixed(2)}×`;
        byId("fastest-configurations").append(item);
    }
    drawSpeedupChart();
}

function showResults(event) {
    for (const [key, label] of Object.entries(labels)) {
        const figure = document.createElement("figure");
        const image = document.createElement("img");
        const caption = document.createElement("figcaption");
        image.src = `data:image/png;base64,${event.images[key]}`;
        image.alt = label;
        caption.textContent = label;
        figure.append(image, caption);
        byId("image-results").append(figure);
    }

    for (const row of event.rows) {
        const tr = document.createElement("tr");
        const format = (value) => Number(value).toFixed(3);
        const sequentialTime = Number(row.sequential_ms);
        const parallelTime = Number(row.parallel_ms);
        let faster = "Tie";
        if (sequentialTime < parallelTime) {
            faster = "Sequential";
        } else if (parallelTime < sequentialTime) {
            faster = "OpenMP";
        }
        const cells = [
            row.filter === "gaussian" ? "Gaussian blur" : "Sobel edges",
            row.threads, format(sequentialTime), format(parallelTime),
            `${format(row.speedup)}×`, faster, row.equivalent === "true" ? "Yes" : "No",
        ];
        for (const value of cells) tr.insertCell().textContent = value;
        byId("timings").append(tr);
    }

    csvUrl = URL.createObjectURL(new Blob([event.csv], { type: "text/csv" }));
    byId("download").href = csvUrl;
    results.hidden = false;
    showSpeedupChart(event.rows);
}

fileInput.addEventListener("change", () => {
    if (fileInput.files[0]) selectImage(fileInput.files[0]);
    fileInput.value = "";
});
dropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (!busy) dropZone.classList.add("dragging");
});
dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragging"));
dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
    if (!busy && event.dataTransfer.files[0]) selectImage(event.dataTransfer.files[0]);
});

sample.addEventListener("click", async () => {
    setBusy(true);
    try {
        const response = await fetch("/sample.png");
        if (!response.ok) throw new Error("Could not load the sample image.");
        selectImage(new File([await response.blob()], "img1.png", { type: "image/png" }));
    } catch (error) {
        showError(error.message);
    } finally {
        setBusy(false);
    }
});

run.addEventListener("click", async () => {
    resetResults();
    setBusy(true);
    setStep("load", "active");
    activeStep = "load";
    run.textContent = "Processing…";
    try {
        const response = await fetch("/process", {
            method: "POST",
            headers: { "Content-Type": "application/octet-stream" },
            body: selectedFile,
        });
        if (!response.ok) throw new Error(`Upload failed (HTTP ${response.status}).`);
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += value;
            let end;
            while ((end = buffer.indexOf("\n")) !== -1) {
                const event = JSON.parse(buffer.slice(0, end));
                buffer = buffer.slice(end + 1);
                if (event.error) throw new Error(event.error);
                if (event.done) setStep(event.done, "done");
                if (event.active) {
                    activeStep = event.active;
                    setStep(activeStep, "active");
                }
                if (event.images) showResults(event);
            }
        }
        if (results.hidden) throw new Error("The processor did not return results.");
    } catch (error) {
        showError(error.message);
    } finally {
        run.textContent = "Run pipeline";
        setBusy(false);
    }
});
