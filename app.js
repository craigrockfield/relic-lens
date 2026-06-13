const views = {
  scan: document.querySelector("#scanView"),
  result: document.querySelector("#resultView"),
  collection: document.querySelector("#collectionView"),
  profile: document.querySelector("#profileView"),
};

const cameraFeed = document.querySelector("#cameraFeed");
const cameraEmpty = document.querySelector("#cameraEmpty");
const cameraOverlay = document.querySelector("#cameraOverlay");
const captureCanvas = document.querySelector("#captureCanvas");
const capturePreview = document.querySelector("#capturePreview");
const cameraButton = document.querySelector("#cameraButton");
const cameraButtonText = cameraButton.querySelector("span");
const scanLine = document.querySelector("#scanLine");
const resultImage = document.querySelector("#resultImage");
const photoInput = document.querySelector("#photoInput");
const saveDialog = document.querySelector("#saveDialog");
const helpDialog = document.querySelector("#helpDialog");
const toast = document.querySelector("#toast");
const dateInput = document.querySelector("#itemDate");

let stream = null;
let capturedImage = "";
let currentAnalysis = null;
let collection = JSON.parse(localStorage.getItem("relic-lens-collection") || "[]");

function showView(name) {
  Object.values(views).forEach((view) => view.classList.remove("active"));
  views[name].classList.add("active");
  document.querySelectorAll(".bottom-nav button").forEach((button) => {
    button.classList.toggle("active", button.dataset.go === name || (name === "result" && button.dataset.go === "scan"));
  });
  if (name !== "scan" && stream) stopCamera();
  if (name === "collection") renderCollection();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll("[data-go]").forEach((button) => {
  button.addEventListener("click", () => showView(button.dataset.go));
});

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showToast("Live camera is unavailable here. Use a photo instead.");
    photoInput.click();
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 }, height: { ideal: 1200 } },
      audio: false,
    });
    cameraFeed.srcObject = stream;
    await cameraFeed.play();
    cameraFeed.hidden = false;
    capturePreview.hidden = true;
    cameraEmpty.hidden = true;
    cameraOverlay.hidden = false;
    cameraButtonText.textContent = "Scan object";
    cameraButton.dataset.mode = "capture";
  } catch (error) {
    showToast("Camera permission was not granted. You can choose a photo instead.");
  }
}

function stopCamera() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
  cameraFeed.srcObject = null;
}

function captureCamera() {
  const width = cameraFeed.videoWidth;
  const height = cameraFeed.videoHeight;
  if (!width || !height) return;

  capturedImage = imageToDataUrl(cameraFeed, width, height);
  capturePreview.src = capturedImage;
  capturePreview.hidden = false;
  cameraFeed.hidden = true;
  cameraOverlay.hidden = true;
  stopCamera();
  analyseImage();
}

function imageToDataUrl(source, originalWidth, originalHeight) {
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(originalWidth, originalHeight));
  captureCanvas.width = Math.round(originalWidth * scale);
  captureCanvas.height = Math.round(originalHeight * scale);
  captureCanvas
    .getContext("2d")
    .drawImage(source, 0, 0, captureCanvas.width, captureCanvas.height);
  return captureCanvas.toDataURL("image/jpeg", 0.82);
}

async function analyseImage() {
  scanLine.hidden = false;
  cameraButton.disabled = true;
  cameraButtonText.textContent = "Analysing…";
  currentAnalysis = null;

  try {
    const response = await fetch("/api/analyse", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ image: capturedImage }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.analysis) {
      throw new Error(payload.error || "The image could not be analysed.");
    }
    currentAnalysis = payload.analysis;
    renderAnalysis(currentAnalysis);
    resultImage.src = capturedImage;
    showView("result");
  } catch (error) {
    showToast(error.message || "Analysis failed. Please try another photograph.");
    capturePreview.hidden = false;
  } finally {
    scanLine.hidden = true;
    cameraButton.disabled = false;
    cameraButton.dataset.mode = "start";
    cameraButtonText.textContent = "Open camera";
  }
}

cameraButton.addEventListener("click", () => {
  if (cameraButton.dataset.mode === "capture") captureCamera();
  else startCamera();
});

photoInput.addEventListener("change", (event) => {
  const [file] = event.target.files;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      capturedImage = imageToDataUrl(image, image.naturalWidth, image.naturalHeight);
      capturePreview.src = capturedImage;
      capturePreview.hidden = false;
      cameraEmpty.hidden = true;
      analyseImage();
    };
    image.onerror = () => showToast("That photograph could not be opened.");
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
});

document.querySelector("#backToScan").addEventListener("click", resetScanner);

function resetScanner() {
  capturedImage = "";
  currentAnalysis = null;
  capturePreview.hidden = true;
  cameraFeed.hidden = false;
  cameraEmpty.hidden = false;
  cameraOverlay.hidden = true;
  photoInput.value = "";
  showView("scan");
}

document.querySelector("#readMoreButton").addEventListener("click", (event) => {
  const extra = document.querySelector("#historyMore");
  extra.hidden = !extra.hidden;
  event.currentTarget.innerHTML = extra.hidden ? "Read full history <span>→</span>" : "Show less <span>↑</span>";
});

document.querySelector("#shareButton").addEventListener("click", async () => {
  if (!currentAnalysis) return;
  const data = {
    title: `${currentAnalysis.identification} · Relic Lens`,
    text: `Likely ${currentAnalysis.identification}, ${currentAnalysis.date_range}. Estimated value: ${formatValue(currentAnalysis)}.`,
  };
  try {
    if (navigator.share) await navigator.share(data);
    else {
      await navigator.clipboard.writeText(`${data.title}\n${data.text}`);
      showToast("Result copied to clipboard");
    }
  } catch (error) {
    if (error.name !== "AbortError") showToast("Sharing is not available right now");
  }
});

document.querySelector("#addCollectionButton").addEventListener("click", () => {
  if (!currentAnalysis) return;
  document.querySelector("#itemName").value = currentAnalysis.identification;
  dateInput.value = new Date().toISOString().slice(0, 10);
  saveDialog.showModal();
});

document.querySelector("#saveForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const item = {
    id: crypto.randomUUID?.() || String(Date.now()),
    name: document.querySelector("#itemName").value.trim(),
    paid: Number(document.querySelector("#itemPrice").value || 0),
    date: dateInput.value,
    location: document.querySelector("#itemLocation").value.trim(),
    notes: document.querySelector("#itemNotes").value.trim(),
    image: capturedImage,
    estimateLow: currentAnalysis.value_low_gbp,
    estimateHigh: currentAnalysis.value_high_gbp,
    rarity: currentAnalysis.rarity,
    identification: currentAnalysis,
  };
  collection.unshift(item);
  localStorage.setItem("relic-lens-collection", JSON.stringify(collection));
  saveDialog.close();
  document.querySelector("#saveForm").reset();
  showToast("Added to your collection");
  showView("collection");
});

function renderCollection() {
  const query = document.querySelector("#collectionSearch").value.trim().toLowerCase();
  const filter = document.querySelector("#collectionFilter").value;
  const filtered = collection.filter((item) => {
    const matchesQuery = !query || [item.name, item.location, item.notes].join(" ").toLowerCase().includes(query);
    const matchesFilter = filter === "all" || item.rarity.toLowerCase() === filter;
    return matchesQuery && matchesFilter;
  });

  document.querySelector("#collectionCount").textContent = collection.length;
  const totalValue = collection.reduce((sum, item) => sum + item.estimateHigh, 0);
  document.querySelector("#collectionValue").textContent = `£${totalValue.toLocaleString("en-GB")}`;
  document.querySelector("#rareCount").textContent = collection.filter((item) => ["Rare", "Extremely rare"].includes(item.rarity)).length;

  const grid = document.querySelector("#collectionGrid");
  const empty = document.querySelector("#emptyCollection");
  grid.innerHTML = "";
  empty.hidden = collection.length > 0;

  filtered.forEach((item) => {
    const article = document.createElement("article");
    article.className = "collection-item";
    article.innerHTML = `
      <div class="item-image">
        <img src="${item.image}" alt="${escapeHtml(item.name)}" />
        <span class="item-rarity">${escapeHtml(item.rarity)}</span>
      </div>
      <div class="item-content">
        <h3>${escapeHtml(item.name)}</h3>
        <p>${escapeHtml(item.location || "Location not recorded")}</p>
        <footer>
          <strong>£${item.estimateLow}–£${item.estimateHigh}</strong>
          <button data-delete="${item.id}" aria-label="Remove ${escapeHtml(item.name)}">×</button>
        </footer>
      </div>`;
    grid.appendChild(article);
  });

  grid.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      collection = collection.filter((item) => item.id !== button.dataset.delete);
      localStorage.setItem("relic-lens-collection", JSON.stringify(collection));
      renderCollection();
      showToast("Item removed");
    });
  });
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value;
  return div.innerHTML;
}

function renderAnalysis(analysis) {
  document.querySelector("#resultTitle").textContent = analysis.identification;
  document.querySelector("#resultOrigin").textContent = [analysis.origin, analysis.date_range]
    .filter(Boolean)
    .join(" · ");
  document.querySelector("#resultConfidence").textContent = `${analysis.confidence}% match confidence`;
  document.querySelector("#resultValue").textContent = formatValue(analysis);
  document.querySelector("#resultValueBasis").textContent =
    analysis.value_basis || "Broad UK retail estimate";
  document.querySelector("#resultRarity").textContent = analysis.rarity;
  document.querySelector("#resultHistory").textContent = analysis.history;
  document.querySelector("#resultHistoryMore").textContent = analysis.original_context;
  document.querySelector("#resultCaution").textContent = analysis.caution;
  document.querySelector("#resultCautionTitle").textContent =
    analysis.confidence < 55 ? "Low-confidence result" : "Worth a closer look";

  const details = [
    ["Material", analysis.materials],
    ["Likely origin", analysis.origin],
    ["Condition", analysis.condition],
    ["Look for", analysis.checks.join("; ")],
  ];
  document.querySelector("#resultDetails").innerHTML = details
    .map(
      ([label, value]) =>
        `<li><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></li>`,
    )
    .join("");

  const rarityLevels = {
    Common: 1,
    Uncommon: 2,
    Scarce: 3,
    Rare: 4,
    "Extremely rare": 5,
    Unknown: 0,
  };
  document.querySelectorAll("#rarityScale i").forEach((bar, index) => {
    bar.classList.toggle("lit", index < (rarityLevels[analysis.rarity] || 0));
  });
}

function formatValue(analysis) {
  const low = Number(analysis.value_low_gbp || 0);
  const high = Number(analysis.value_high_gbp || 0);
  if (!low && !high) return "Not enough evidence";
  return `£${low.toLocaleString("en-GB")}–£${high.toLocaleString("en-GB")}`;
}

document.querySelector("#collectionSearch").addEventListener("input", renderCollection);
document.querySelector("#collectionFilter").addEventListener("change", renderCollection);

document.querySelector("#helpButton").addEventListener("click", () => helpDialog.showModal());
document.querySelector("#closeHelp").addEventListener("click", () => helpDialog.close());
document.querySelector("#understoodButton").addEventListener("click", () => helpDialog.close());

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2500);
}

window.addEventListener("beforeunload", stopCamera);
renderCollection();
