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
        const cells = [
            row.filter === "gaussian" ? "Gaussian blur" : "Sobel edges",
            row.threads, format(row.sequential_ms), format(row.parallel_ms),
            `${format(row.speedup)}×`, row.equivalent === "true" ? "Yes" : "No",
        ];
        for (const value of cells) tr.insertCell().textContent = value;
        byId("timings").append(tr);
    }

    csvUrl = URL.createObjectURL(new Blob([event.csv], { type: "text/csv" }));
    byId("download").href = csvUrl;
    results.hidden = false;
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
