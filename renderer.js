const dirInput = document.getElementById("dirInput");
const chooseBtn = document.getElementById("chooseBtn");
const scanBtn = document.getElementById("scanBtn");
const combineBtn = document.getElementById("combineBtn");
const preview = document.getElementById("preview");
const status = document.getElementById("status");

function setStatus(message, ok = false) {
  status.textContent = message;
  status.className = ok ? "status success" : "status";
}

function renderPreview(items) {
  preview.innerHTML = "";
  for (const item of items) {
    const li = document.createElement("li");
    li.textContent = `${item.subdir}/${item.path.split("/").pop()}`;
    preview.appendChild(li);
  }
}

chooseBtn.addEventListener("click", async () => {
  const dir = await window.pdfCombiner.selectDirectory();
  if (dir) {
    dirInput.value = dir;
    preview.innerHTML = "";
    setStatus("");
    combineBtn.disabled = true;
  }
});

scanBtn.addEventListener("click", async () => {
  const dir = dirInput.value.trim();
  if (!dir) {
    setStatus("Pick a directory first.");
    return;
  }
  setStatus("Scanning...");
  try {
    const items = await window.pdfCombiner.scan(dir);
    if (!items.length) {
      renderPreview([]);
      combineBtn.disabled = true;
      setStatus("No PDFs found in first-level subdirectories.");
      return;
    }
    renderPreview(items);
    combineBtn.disabled = false;
    setStatus(`Found ${items.length} PDFs.`);
  } catch (err) {
    setStatus(`Scan failed: ${err.message}`);
  }
});

combineBtn.addEventListener("click", async () => {
  const dir = dirInput.value.trim();
  if (!dir) {
    setStatus("Pick a directory first.");
    return;
  }
  setStatus("Combining...");
  combineBtn.disabled = true;
  try {
    const result = await window.pdfCombiner.combine(dir);
    if (!result.ok) {
      setStatus(result.message);
      return;
    }
    const chunkInfo = result.chunkCount ? ` Split into ${result.chunkCount} chunks.` : "";
    setStatus(`Combined ${result.count} PDFs. Output: ${result.outPath}.${chunkInfo}`, true);
  } catch (err) {
    setStatus(`Combine failed: ${err.message}`);
  } finally {
    combineBtn.disabled = false;
  }
});
