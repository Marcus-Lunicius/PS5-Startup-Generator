const exportBtn = document.getElementById("exportBtn");
const statusEl = document.getElementById("status");

function getSupportedMimeType() {
  const candidates = [
    'video/mp4;codecs="avc1.42E01E"',
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm",
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return "";
}

exportBtn.addEventListener("click", () => {
  const durationSec = parseFloat(document.getElementById("u_duration").value);
  const mimeType = getSupportedMimeType();

  if (!mimeType) {
    statusEl.textContent = "MediaRecorder not supported in this browser.";
    return;
  }

  const ext = mimeType.includes("mp4") ? "mp4" : "webm";
  const stream = canvas.captureStream(60);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 18_000_000,
  });

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ps5-pro-startup-${Date.now()}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);

    window.shaderState.isExporting = false;
    window.shaderState.startTime = performance.now();
    exportBtn.disabled = false;
    statusEl.textContent = `Exported .${ext.toUpperCase()} (${durationSec}s)`;
  };

  // Reset timeline to 0 and start recording
  exportBtn.disabled = true;
  window.shaderState.isExporting = true;
  window.shaderState.startTime = performance.now();
  recorder.start();

  let remaining = durationSec;
  statusEl.textContent = `Rendering... ${remaining}s left`;

  const countdown = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      statusEl.textContent = `Rendering... ${remaining}s left`;
    } else {
      clearInterval(countdown);
    }
  }, 1000);

  setTimeout(() => {
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
  }, durationSec * 1000);
});
