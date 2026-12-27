/* ==========================================================================
   DocMadeSimple — App Logic (Vanilla JavaScript)
   --------------------------------------------------------------------------
   Focused solely on Handwritten Notes to Text (4-step wizard):
     1. Config & App State
     2. DOM Element References
     3. Navigation, Step Indicators & Theme Toggle
     4. Image Loading, Camera Modal & Drop Zone Helpers
     5. Written to Text Wizard (Steps 1 -> 2 -> 3 -> 4)
     6. Export Helpers (Multi-page PDF & Paginated A4 JPG)
     7. Event Listeners & Startup

   Backend startup:
     export OCR_API_KEY="your_api_key_here"
     ./venv/bin/python backend/app.py
   ========================================================================== */

'use strict';

/* --------------------------------------------------------------------------
   1. Config & App State
   -------------------------------------------------------------------------- */
const CONFIG = {
  OCR_API_URL: 'https://docmadesimple.onrender-api.com/ocr',
  ACCEPTED_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  MAX_IMAGE_EDGE: 1600,
  THEME_KEY: 'docmadesimple-theme',
};

const state = {
  view: 'home',         // 'home' | 'ocr'
  ocrStep: 1,           // 1..4
  ocrRunId: 0,          // Cancels pending navigation if user exits mid-conversion
  isConverting: false,  // Prevents accidental double-submit
  cameraStream: null,
  nextPageId: 1,

  // Each page: { id, name, sourceCanvas, dataUrl, text }
  ocrPages: [],
  ocrActiveIndex: 0,
  combinePages: false,  // false = separate page per photo, true = flow into continuous pages
};

/* --------------------------------------------------------------------------
   2. DOM Element References
   -------------------------------------------------------------------------- */
const el = {
  // Header & top-level views
  brandHomeBtn: document.getElementById('brand-home-btn'),
  headerHomeBtn: document.getElementById('header-home-btn'),
  startOcrBtn: document.getElementById('start-ocr-btn'),
  themeToggle: document.getElementById('theme-toggle'),
  metaThemeColor: document.getElementById('meta-theme-color'),
  viewHome: document.getElementById('view-home'),
  viewOcr: document.getElementById('view-ocr'),

  // Wizard indicators & steps
  ocrIndicators: document.querySelectorAll('[data-ocr-indicator]'),
  ocrStep1: document.getElementById('ocr-step-1'),
  ocrStep2: document.getElementById('ocr-step-2'),
  ocrStep3: document.getElementById('ocr-step-3'),
  ocrStep4: document.getElementById('ocr-step-4'),

  // Step 1: Add Photo
  ocrFileInput: document.getElementById('ocr-file-input'),
  ocrDropZone: document.getElementById('ocr-drop-zone'),
  ocrUploadBtn: document.getElementById('ocr-upload-btn'),
  ocrCameraBtn: document.getElementById('ocr-camera-btn'),
  ocrThumbList: document.getElementById('ocr-thumb-list'),
  ocrErrorBanner: document.getElementById('ocr-error-banner'),
  ocrStep1Footer: document.getElementById('ocr-step1-footer'),
  ocrConvertBtn: document.getElementById('ocr-convert-btn'),

  // Step 2: Converting
  ocrLoadingMsg: document.getElementById('ocr-loading-msg'),

  // Step 3: Review & Edit
  ocrRefImg: document.getElementById('ocr-ref-img'),
  ocrRefThumbs: document.getElementById('ocr-ref-thumbs'),
  ocrTextarea: document.getElementById('ocr-textarea'),
  ocrWordCount: document.getElementById('ocr-word-count'),
  ocrPageLabel: document.getElementById('ocr-page-label'),
  ocrBackTo1: document.getElementById('ocr-back-to-1'),
  ocrCopyBtn: document.getElementById('ocr-copy-btn'),
  ocrCopyLabel: document.getElementById('ocr-copy-label'),
  ocrToExportBtn: document.getElementById('ocr-to-export-btn'),

  // Step 4: Export
  ocrLayoutBar: document.getElementById('ocr-layout-bar'),
  ocrLayoutHint: document.getElementById('ocr-layout-hint'),
  ocrLayoutBtns: document.querySelectorAll('[data-layout]'),
  ocrExportPreview: document.getElementById('ocr-export-preview'),
  ocrExportPdfBtn: document.getElementById('ocr-export-pdf-btn'),
  ocrExportJpgBtn: document.getElementById('ocr-export-jpg-btn'),
  ocrBackTo3: document.getElementById('ocr-back-to-3'),
  ocrStartOverBtn: document.getElementById('ocr-start-over-btn'),

  // Shared print area, camera modal & toast
  printRoot: document.getElementById('print-root'),
  cameraModal: document.getElementById('camera-modal'),
  cameraVideo: document.getElementById('camera-video'),
  cameraFallback: document.getElementById('camera-fallback'),
  cameraFallbackMsg: document.getElementById('camera-fallback-msg'),
  cameraCloseBtn: document.getElementById('camera-close-btn'),
  cameraCancelBtn: document.getElementById('camera-cancel-btn'),
  captureBtn: document.getElementById('capture-btn'),
  toast: document.getElementById('toast'),
};

/* --------------------------------------------------------------------------
   3. Navigation, Step Indicators & Theme Toggle
   -------------------------------------------------------------------------- */
function showView(viewName) {
  state.view = viewName;
  el.viewHome.hidden = viewName !== 'home';
  el.viewOcr.hidden = viewName !== 'ocr';
  el.headerHomeBtn.hidden = viewName === 'home';

  if (viewName === 'home') {
    state.ocrRunId++;
    state.isConverting = false;
  } else {
    goToStep(1);
    renderThumbnails();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function goToStep(step) {
  state.ocrStep = step;
  el.ocrStep1.hidden = step !== 1;
  el.ocrStep2.hidden = step !== 2;
  el.ocrStep3.hidden = step !== 3;
  el.ocrStep4.hidden = step !== 4;

  el.ocrIndicators.forEach((item) => {
    const num = Number(item.dataset.ocrIndicator);
    item.classList.toggle('is-active', num === step);
    item.classList.toggle('is-done', num < step);
  });

  if (step === 3) renderReviewStep();
  if (step === 4) renderExportStep();
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  if (el.metaThemeColor) {
    el.metaThemeColor.setAttribute('content', next === 'dark' ? '#0d1016' : '#eef2f6');
  }
  try {
    localStorage.setItem(CONFIG.THEME_KEY, next);
  } catch (err) {
    // Ignore storage errors
  }
}

/* --------------------------------------------------------------------------
   4. Image Loading, Camera Modal & Drop Zone Helpers
   -------------------------------------------------------------------------- */
function imageToCanvas(imgOrCanvas) {
  const rawW = imgOrCanvas.naturalWidth || imgOrCanvas.width;
  const rawH = imgOrCanvas.naturalHeight || imgOrCanvas.height;
  const scale = Math.min(1, CONFIG.MAX_IMAGE_EDGE / Math.max(rawW, rawH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rawW * scale));
  canvas.height = Math.max(1, Math.round(rawH * scale));
  canvas.getContext('2d').drawImage(imgOrCanvas, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function addImagePage(imgOrCanvas, name) {
  const sourceCanvas = imageToCanvas(imgOrCanvas);
  const id = state.nextPageId++;

  state.ocrPages.push({
    id,
    name: name || `Note ${id}`,
    sourceCanvas,
    dataUrl: sourceCanvas.toDataURL('image/jpeg', 0.85),
    text: '',
  });
  clearError();
  renderThumbnails();
}

function handleFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => CONFIG.ACCEPTED_TYPES.includes(f.type));
  if (!files.length) {
    showToast('Please choose JPG, PNG, or WebP images.');
    return;
  }

  let loaded = 0;
  files.forEach((file) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      addImagePage(img, file.name);
      URL.revokeObjectURL(url);
      loaded++;
      if (loaded === files.length) {
        showToast(files.length === 1 ? 'Added 1 photo.' : `Added ${files.length} photos.`);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      showToast(`Could not open "${file.name}".`);
    };
    img.src = url;
  });
}

function setupDropZone() {
  el.ocrDropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.ocrDropZone.classList.add('is-dragover');
  });
  el.ocrDropZone.addEventListener('dragleave', (e) => {
    if (!el.ocrDropZone.contains(e.relatedTarget)) {
      el.ocrDropZone.classList.remove('is-dragover');
    }
  });
  el.ocrDropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.ocrDropZone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
  });
  el.ocrDropZone.addEventListener('click', (e) => {
    if (!e.target.closest('button')) el.ocrFileInput.click();
  });
  el.ocrDropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.ocrFileInput.click();
    }
  });
}

async function openCamera() {
  el.cameraModal.hidden = false;
  el.cameraVideo.hidden = false;
  el.cameraFallback.hidden = true;
  el.captureBtn.disabled = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showCameraFallback('Camera is unavailable here (requires HTTPS or localhost). Please upload an image instead.');
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    state.cameraStream = stream;
    el.cameraVideo.srcObject = stream;
    el.captureBtn.disabled = false;
  } catch (err) {
    const msg =
      err.name === 'NotAllowedError'
        ? 'Camera permission denied. Allow access in browser settings or upload an image.'
        : 'Could not start camera. Please upload an image instead.';
    showCameraFallback(msg);
  }
}

function showCameraFallback(message) {
  el.cameraVideo.hidden = true;
  el.cameraFallback.hidden = false;
  el.cameraFallbackMsg.textContent = message;
}

function closeCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((track) => track.stop());
    state.cameraStream = null;
  }
  el.cameraVideo.srcObject = null;
  el.cameraModal.hidden = true;
}

function captureCameraPhoto() {
  if (!el.cameraVideo.videoWidth) return;
  const snap = document.createElement('canvas');
  snap.width = el.cameraVideo.videoWidth;
  snap.height = el.cameraVideo.videoHeight;
  snap.getContext('2d').drawImage(el.cameraVideo, 0, 0);

  const label = `Photo ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  addImagePage(snap, label);
  closeCamera();
  showToast('Photo captured!');
}

/* --------------------------------------------------------------------------
   5. Written to Text Wizard (Steps 1 -> 2 -> 3 -> 4)
   -------------------------------------------------------------------------- */
function showError(message) {
  el.ocrErrorBanner.textContent = message;
  el.ocrErrorBanner.hidden = false;
}

function clearError() {
  el.ocrErrorBanner.textContent = '';
  el.ocrErrorBanner.hidden = true;
}

function renderThumbnails() {
  const hasPages = state.ocrPages.length > 0;
  el.ocrThumbList.hidden = !hasPages;
  el.ocrStep1Footer.hidden = !hasPages;
  el.ocrConvertBtn.disabled = state.isConverting;
  el.ocrThumbList.innerHTML = '';

  state.ocrPages.forEach((page, index) => {
    const card = document.createElement('div');
    card.className = 'thumb-card';

    const img = document.createElement('img');
    img.src = page.dataUrl;
    img.alt = `Note page ${index + 1}`;

    const label = document.createElement('span');
    label.className = 'thumb-label';
    label.textContent = `Page ${index + 1}`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'thumb-remove';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Remove page ${index + 1}`);
    removeBtn.addEventListener('click', () => {
      state.ocrPages.splice(index, 1);
      clearError();
      renderThumbnails();
    });

    card.append(img, label, removeBtn);
    el.ocrThumbList.appendChild(card);
  });
}

async function runOcrConversion() {
  if (!state.ocrPages.length || state.isConverting) return;

  clearError();
  state.isConverting = true;
  el.ocrConvertBtn.disabled = true;

  const runId = ++state.ocrRunId;
  state.ocrActiveIndex = 0;
  goToStep(2);

  try {
    for (let i = 0; i < state.ocrPages.length; i++) {
      el.ocrLoadingMsg.textContent =
        state.ocrPages.length === 1
          ? 'Reading handwriting from your note...'
          : `Reading page ${i + 1} of ${state.ocrPages.length}...`;

      const text = await extractTextFromPage(state.ocrPages[i]);
      if (runId !== state.ocrRunId) return; // User navigated home
      state.ocrPages[i].text = text;
    }

    state.isConverting = false;
    goToStep(3);
  } catch (err) {
    if (runId !== state.ocrRunId) return;
    state.isConverting = false;

    const msg =
      err.name === 'TypeError'
        ? 'Could not reach the Flask server at http://127.0.0.1:5000. Make sure backend/app.py is running.'
        : err.message || 'OCR failed. Please try again.';

    goToStep(1);
    renderThumbnails();
    showError(msg);
    showToast('Conversion failed — see details above.');
  }
}

async function extractTextFromPage(page) {
  const blob = await new Promise((resolve) =>
    page.sourceCanvas.toBlob(resolve, 'image/jpeg', 0.9)
  );
  if (!blob) throw new Error('Could not prepare image for upload.');

  const formData = new FormData();
  formData.append('image', blob, page.name || 'note.jpg');
  formData.append('mode', 'handwriting');

  const res = await fetch(CONFIG.OCR_API_URL, {
    method: 'POST',
    body: formData,
  });

  let data = {};
  try {
    data = await res.json();
  } catch {
    // Non-JSON response body
  }

  if (!res.ok) {
    throw new Error(data.error || `OCR server returned HTTP ${res.status}.`);
  }

  return data.text || '';
}

function renderReviewStep() {
  const page = state.ocrPages[state.ocrActiveIndex];
  if (!page) return;

  el.ocrRefImg.src = page.dataUrl;
  el.ocrTextarea.value = page.text;
  el.ocrPageLabel.textContent =
    state.ocrPages.length > 1
      ? `Page ${state.ocrActiveIndex + 1} of ${state.ocrPages.length}`
      : 'Page 1';
  updateWordCount();

  // Reference thumbnail strip for multi-page notes
  const showStrip = state.ocrPages.length > 1;
  el.ocrRefThumbs.hidden = !showStrip;
  el.ocrRefThumbs.innerHTML = '';

  if (showStrip) {
    state.ocrPages.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mini-thumb${idx === state.ocrActiveIndex ? ' is-active' : ''}`;
      btn.setAttribute('aria-label', `Review page ${idx + 1}`);
      btn.addEventListener('click', () => {
        saveCurrentEdit();
        state.ocrActiveIndex = idx;
        renderReviewStep();
      });

      const img = document.createElement('img');
      img.src = p.dataUrl;
      img.alt = `Page ${idx + 1}`;
      btn.appendChild(img);
      el.ocrRefThumbs.appendChild(btn);
    });
  }
}

function saveCurrentEdit() {
  const page = state.ocrPages[state.ocrActiveIndex];
  if (page) page.text = el.ocrTextarea.value;
}

function updateWordCount() {
  const val = el.ocrTextarea.value;
  const words = val.trim() ? val.trim().split(/\s+/).length : 0;
  el.ocrWordCount.textContent = `${words} ${words === 1 ? 'word' : 'words'} · ${val.length} characters`;
}

async function copyText() {
  const text = el.ocrTextarea.value;
  if (!text.trim()) return;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      el.ocrTextarea.select();
      document.execCommand('copy');
      window.getSelection()?.removeAllRanges();
    }
    el.ocrCopyLabel.textContent = 'Copied!';
    showToast('Text copied to clipboard.');
    setTimeout(() => {
      el.ocrCopyLabel.textContent = 'Copy Text';
    }, 1500);
  } catch {
    showToast('Could not copy text.');
  }
}

function getExportSections() {
  const texts = state.ocrPages.map((p) => p.text.trim());
  if (state.combinePages && texts.length > 1) {
    return [texts.filter(Boolean).join('\n\n')];
  }
  return texts;
}

function renderExportStep() {
  const isMultiPhoto = state.ocrPages.length > 1;
  el.ocrLayoutBar.hidden = !isMultiPhoto;

  el.ocrLayoutBtns.forEach((btn) => {
    const isCombine = btn.dataset.layout === 'combine';
    btn.classList.toggle('is-active', isCombine === state.combinePages);
  });

  if (isMultiPhoto) {
    el.ocrLayoutHint.textContent = state.combinePages
      ? 'Combined into one continuous flow — exports as 1 page if it fits.'
      : 'Each photo starts on a new page.';
  }

  const sections = getExportSections();
  const preview = sections
    .map((text, i) => (sections.length > 1 ? `--- Page ${i + 1} ---\n${text}` : text))
    .join('\n\n');
  el.ocrExportPreview.textContent = preview || '(No text)';
}

function resetAndGoHome() {
  state.ocrPages = [];
  state.ocrActiveIndex = 0;
  state.combinePages = false;
  state.isConverting = false;
  el.ocrFileInput.value = '';
  el.ocrTextarea.value = '';
  clearError();
  showView('home');
}

/* --------------------------------------------------------------------------
   6. Export Helpers (Multi-page PDF & Paginated A4 JPG)
   -------------------------------------------------------------------------- */
function exportAsPdf() {
  const sections = getExportSections();
  el.printRoot.innerHTML = sections
    .map((text, i) => {
      const heading =
        sections.length > 1
          ? `<div class="print-page-label">DocMadeSimple &middot; Page ${i + 1} of ${sections.length}</div>`
          : `<div class="print-page-label">DocMadeSimple</div>`;
      return `<div class="print-text-page">${heading}${escapeHtml(text)}</div>`;
    })
    .join('');

  requestAnimationFrame(() => window.print());
}

/**
 * Splits text across one or more A4-ratio canvases so long notes never clip.
 */
function renderTextToCanvases(text) {
  const width = 1240;
  const height = 1754;
  const padX = 110;
  const padTop = 156;
  const padBottom = 100;
  const lineHeight = 46;
  const maxLineWidth = width - padX * 2;
  const maxLinesPerPage = Math.floor((height - padTop - padBottom) / lineHeight);

  // Measure and wrap all lines first
  const measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = '30px Georgia, "Times New Roman", serif';

  const wrappedLines = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      wrappedLines.push('');
      continue;
    }
    let line = '';
    for (const word of para.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (measureCtx.measureText(candidate).width > maxLineWidth && line) {
        wrappedLines.push(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) wrappedLines.push(line);
  }

  // Group wrapped lines into pages
  const chunks = [];
  for (let i = 0; i < wrappedLines.length; i += maxLinesPerPage) {
    chunks.push(wrappedLines.slice(i, i + maxLinesPerPage));
  }
  if (!chunks.length) chunks.push(['']);

  return chunks.map((lines) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0f766e';
    ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('DocMadeSimple', padX, 74);

    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, 96);
    ctx.lineTo(width - padX, 96);
    ctx.stroke();

    ctx.fillStyle = '#121720';
    ctx.font = '30px Georgia, "Times New Roman", serif';
    lines.forEach((line, idx) => {
      if (line) ctx.fillText(line, padX, padTop + idx * lineHeight);
    });

    return canvas;
  });
}

function exportAsJpg() {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const allCanvases = [];

  getExportSections().forEach((text) => {
    allCanvases.push(...renderTextToCanvases(text));
  });

  const isMulti = allCanvases.length > 1;
  allCanvases.forEach((canvas, i) => {
    // Stamp page indicator at top-right if multi-page
    if (isMulti) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#64748b';
      ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const label = `Page ${i + 1} of ${allCanvases.length}`;
      const labelWidth = ctx.measureText(label).width;
      ctx.fillText(label, canvas.width - 110 - labelWidth, 74);
    }

    const filename = isMulti
      ? `docmadesimple-notes-page-${i + 1}-${dateStamp}.jpg`
      : `docmadesimple-notes-${dateStamp}.jpg`;

    setTimeout(() => {
      canvas.toBlob(
        (blob) => {
          if (blob) downloadBlob(blob, filename);
        },
        'image/jpeg',
        0.92
      );
    }, i * 180);
  });

  showToast(
    isMulti
      ? `Downloading ${allCanvases.length} JPG images...`
      : 'Downloaded JPG image.'
  );
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

let toastTimer = null;
function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2400);
}

/* --------------------------------------------------------------------------
   7. Event Listeners & Startup
   -------------------------------------------------------------------------- */
function bindEvents() {
  // Navigation & theme
  el.brandHomeBtn.addEventListener('click', () => showView('home'));
  el.headerHomeBtn.addEventListener('click', () => showView('home'));
  el.startOcrBtn.addEventListener('click', () => showView('ocr'));
  el.themeToggle.addEventListener('click', toggleTheme);

  // Step 1: Add Photo
  el.ocrUploadBtn.addEventListener('click', () => el.ocrFileInput.click());
  el.ocrFileInput.addEventListener('change', (e) => {
    if (e.target.files?.length) handleFiles(e.target.files);
    e.target.value = '';
  });
  el.ocrCameraBtn.addEventListener('click', openCamera);
  setupDropZone();
  el.ocrConvertBtn.addEventListener('click', runOcrConversion);

  // Step 3: Review & Edit
  el.ocrTextarea.addEventListener('input', () => {
    saveCurrentEdit();
    updateWordCount();
  });
  el.ocrBackTo1.addEventListener('click', () => {
    saveCurrentEdit();
    goToStep(1);
    renderThumbnails();
  });
  el.ocrCopyBtn.addEventListener('click', copyText);
  el.ocrToExportBtn.addEventListener('click', () => {
    saveCurrentEdit();
    goToStep(4);
  });

  // Step 4: Export
  el.ocrLayoutBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.combinePages = btn.dataset.layout === 'combine';
      renderExportStep();
    });
  });
  el.ocrExportPdfBtn.addEventListener('click', exportAsPdf);
  el.ocrExportJpgBtn.addEventListener('click', exportAsJpg);
  el.ocrBackTo3.addEventListener('click', () => goToStep(3));
  el.ocrStartOverBtn.addEventListener('click', resetAndGoHome);

  // Clean up print container after printing finishes
  window.addEventListener('afterprint', () => {
    el.printRoot.innerHTML = '';
  });

  // Camera modal
  el.cameraCloseBtn.addEventListener('click', closeCamera);
  el.cameraCancelBtn.addEventListener('click', closeCamera);
  el.captureBtn.addEventListener('click', captureCameraPhoto);
  el.cameraModal.addEventListener('click', (e) => {
    if (e.target === el.cameraModal) closeCamera();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !el.cameraModal.hidden) closeCamera();
  });
}

// Start on Home screen
bindEvents();
showView('home');
