/* ==========================================================================
   DocMadeSimple — App Logic (Vanilla JavaScript)
   ========================================================================== */

'use strict';

const CONFIG = {
  OCR_API_URL: 'https://docmadesimple-api.onrender.com/ocr',
  ACCEPTED_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
  MAX_IMAGE_EDGE: 1600,
  THEME_KEY: 'docmadesimple-theme',
  ACCENT_KEY: 'docmadesimple-accent',
};

const EXPORT_FONT_SIZES = {
  default: { jpgPx: 30, lineHeight: 46, label: 'Default (12pt)' },
  medium:  { jpgPx: 36, lineHeight: 54, label: 'Medium (14.5pt)' },
  large:   { jpgPx: 42, lineHeight: 62, label: 'Large (17pt)' },
};

const state = {
  view: 'home',         // 'home' | 'ocr' | 'about'
  ocrStep: 1,           // 1..4
  ocrRunId: 0,
  isConverting: false,
  cameraStream: null,
  nextPageId: 1,
  dragSrcIndex: null,

  ocrPages: [],
  ocrActiveIndex: 0,
  combinePages: false,
  lineMode: 'reflow',       // 'reflow' | 'preserve'
  exportFontSize: 'default' // 'default' | 'medium' | 'large'
};

const el = {
  brandHomeBtn: document.getElementById('brand-home-btn'),
  menuWrapper: document.getElementById('menu-wrapper'),
  menuToggleBtn: document.getElementById('menu-toggle-btn'),
  dropdownMenu: document.getElementById('header-dropdown-menu'),
  menuHomeBtn: document.getElementById('menu-home-btn'),
  menuAboutBtn: document.getElementById('menu-about-btn'),
  themeToggle: document.getElementById('theme-toggle'),
  themeModeLabel: document.getElementById('theme-mode-label'),
  accentBtns: document.querySelectorAll('[data-accent-btn]'),
  metaThemeColor: document.getElementById('meta-theme-color'),
  startOcrBtn: document.getElementById('start-ocr-btn'),
  aboutBackHomeBtn: document.getElementById('about-back-home-btn'),
  viewHome: document.getElementById('view-home'),
  viewOcr: document.getElementById('view-ocr'),
  viewAbout: document.getElementById('view-about'),

  ocrIndicators: document.querySelectorAll('[data-ocr-indicator]'),
  ocrStep1: document.getElementById('ocr-step-1'),
  ocrStep2: document.getElementById('ocr-step-2'),
  ocrStep3: document.getElementById('ocr-step-3'),
  ocrStep4: document.getElementById('ocr-step-4'),

  ocrFileInput: document.getElementById('ocr-file-input'),
  ocrDropZone: document.getElementById('ocr-drop-zone'),
  ocrUploadBtn: document.getElementById('ocr-upload-btn'),
  ocrCameraBtn: document.getElementById('ocr-camera-btn'),
  ocrLineModeBtns: document.querySelectorAll('[data-line-mode]'),
  ocrLineModeHint: document.getElementById('ocr-line-mode-hint'),
  ocrReorderHint: document.getElementById('ocr-reorder-hint'),
  ocrThumbList: document.getElementById('ocr-thumb-list'),
  ocrErrorBanner: document.getElementById('ocr-error-banner'),
  ocrStep1Footer: document.getElementById('ocr-step1-footer'),
  ocrConvertBtn: document.getElementById('ocr-convert-btn'),

  ocrLoadingMsg: document.getElementById('ocr-loading-msg'),

  ocrRefImg: document.getElementById('ocr-ref-img'),
  ocrRefThumbs: document.getElementById('ocr-ref-thumbs'),
  ocrTextarea: document.getElementById('ocr-textarea'),
  ocrWordCount: document.getElementById('ocr-word-count'),
  ocrPageLabel: document.getElementById('ocr-page-label'),
  ocrBackTo1: document.getElementById('ocr-back-to-1'),
  ocrCopyBtn: document.getElementById('ocr-copy-btn'),
  ocrCopyLabel: document.getElementById('ocr-copy-label'),
  ocrToExportBtn: document.getElementById('ocr-to-export-btn'),

  ocrExportFontBtns: document.querySelectorAll('[data-export-font]'),
  exportFontHint: document.getElementById('export-font-hint'),
  ocrLayoutBar: document.getElementById('ocr-layout-bar'),
  ocrLayoutHint: document.getElementById('ocr-layout-hint'),
  ocrLayoutBtns: document.querySelectorAll('[data-layout]'),
  ocrExportPreview: document.getElementById('ocr-export-preview'),
  ocrExportPdfBtn: document.getElementById('ocr-export-pdf-btn'),
  ocrExportJpgBtn: document.getElementById('ocr-export-jpg-btn'),
  ocrBackTo3: document.getElementById('ocr-back-to-3'),
  ocrStartOverBtn: document.getElementById('ocr-start-over-btn'),

  previewModal: document.getElementById('image-preview-modal'),
  previewTitle: document.getElementById('image-preview-title'),
  previewImg: document.getElementById('preview-modal-img'),
  previewCloseBtn: document.getElementById('preview-close-btn'),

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

function closeMenu() {
  el.dropdownMenu.hidden = true;
  el.menuToggleBtn.setAttribute('aria-expanded', 'false');
}

function toggleMenu() {
  const isOpen = !el.dropdownMenu.hidden;
  el.dropdownMenu.hidden = isOpen;
  el.menuToggleBtn.setAttribute('aria-expanded', String(!isOpen));
}

function showView(viewName) {
  closeMenu();
  state.view = viewName;
  el.viewHome.hidden = viewName !== 'home';
  el.viewOcr.hidden = viewName !== 'ocr';
  el.viewAbout.hidden = viewName !== 'about';

  if (viewName === 'home' || viewName === 'about') {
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

function syncThemeLabel() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (el.themeModeLabel) el.themeModeLabel.textContent = isDark ? 'Dark' : 'Light';
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  if (el.metaThemeColor) {
    el.metaThemeColor.setAttribute('content', next === 'dark' ? '#0d1016' : '#eef2f6');
  }
  syncThemeLabel();
  try { localStorage.setItem(CONFIG.THEME_KEY, next); } catch (err) {}
}

function applyAccent(accent) {
  const valid = ['teal', 'blue', 'indigo', 'violet', 'rose', 'coral', 'amber', 'slate'].includes(accent)
    ? accent
    : 'teal';
  document.documentElement.setAttribute('data-accent', valid);
  el.accentBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.accentBtn === valid);
  });
  try { localStorage.setItem(CONFIG.ACCENT_KEY, valid); } catch (err) {}
}

function setLineMode(mode) {
  state.lineMode = mode === 'preserve' ? 'preserve' : 'reflow';
  el.ocrLineModeBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.lineMode === state.lineMode);
  });
  el.ocrLineModeHint.textContent =
    state.lineMode === 'preserve'
      ? 'Keeps exact line-by-line breaks and indentation (best for code/program notes).'
      : 'Joins wrapped lines into smooth paragraphs.';
}

function setExportFontSize(size) {
  state.exportFontSize = EXPORT_FONT_SIZES[size] ? size : 'default';
  el.ocrExportFontBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.exportFont === state.exportFontSize);
  });
  if (el.exportFontHint) {
    el.exportFontHint.textContent = `Export size: ${EXPORT_FONT_SIZES[state.exportFontSize].label} — applies to PDF and JPG only.`;
  }
}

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
  if (!files.length) { showToast('Please choose JPG, PNG, or WebP images.'); return; }
  let loaded = 0;
  files.forEach((file) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      addImagePage(img, file.name);
      URL.revokeObjectURL(url);
      loaded++;
      if (loaded === files.length) showToast(files.length === 1 ? 'Added 1 photo.' : `Added ${files.length} photos.`);
    };
    img.onerror = () => { URL.revokeObjectURL(url); showToast(`Could not open "${file.name}".`); };
    img.src = url;
  });
}

function openImagePreview(dataUrl, title) {
  el.previewImg.src = dataUrl;
  el.previewTitle.textContent = title || 'Page Preview';
  el.previewModal.hidden = false;
}

function closeImagePreview() {
  el.previewModal.hidden = true;
  el.previewImg.src = '';
}

function setupDropZone() {
  el.ocrDropZone.addEventListener('dragover', (e) => { e.preventDefault(); el.ocrDropZone.classList.add('is-dragover'); });
  el.ocrDropZone.addEventListener('dragleave', (e) => { if (!el.ocrDropZone.contains(e.relatedTarget)) el.ocrDropZone.classList.remove('is-dragover'); });
  el.ocrDropZone.addEventListener('drop', (e) => {
    e.preventDefault(); el.ocrDropZone.classList.remove('is-dragover');
    if (e.dataTransfer?.files?.length) handleFiles(e.dataTransfer.files);
  });
  el.ocrDropZone.addEventListener('click', (e) => { if (!e.target.closest('button')) el.ocrFileInput.click(); });
  el.ocrDropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.ocrFileInput.click(); }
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
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    state.cameraStream = stream;
    el.cameraVideo.srcObject = stream;
    el.captureBtn.disabled = false;
  } catch (err) {
    showCameraFallback(err.name === 'NotAllowedError'
      ? 'Camera permission denied. Allow access in browser settings or upload an image.'
      : 'Could not start camera. Please upload an image instead.');
  }
}

function showCameraFallback(message) {
  el.cameraVideo.hidden = true;
  el.cameraFallback.hidden = false;
  el.cameraFallbackMsg.textContent = message;
}

function closeCamera() {
  if (state.cameraStream) { state.cameraStream.getTracks().forEach((t) => t.stop()); state.cameraStream = null; }
  el.cameraVideo.srcObject = null;
  el.cameraModal.hidden = true;
}

function captureCameraPhoto() {
  if (!el.cameraVideo.videoWidth) return;
  const snap = document.createElement('canvas');
  snap.width = el.cameraVideo.videoWidth;
  snap.height = el.cameraVideo.videoHeight;
  snap.getContext('2d').drawImage(el.cameraVideo, 0, 0);
  addImagePage(snap, `Photo ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
  closeCamera();
  showToast('Photo captured!');
}

function showError(message) { el.ocrErrorBanner.textContent = message; el.ocrErrorBanner.hidden = false; }
function clearError() { el.ocrErrorBanner.textContent = ''; el.ocrErrorBanner.hidden = true; }

function renderThumbnails() {
  const hasPages = state.ocrPages.length > 0;
  el.ocrThumbList.hidden = !hasPages;
  el.ocrStep1Footer.hidden = !hasPages;
  el.ocrReorderHint.hidden = !hasPages;
  el.ocrConvertBtn.disabled = state.isConverting;
  el.ocrThumbList.innerHTML = '';

  state.ocrPages.forEach((page, index) => {
    const card = document.createElement('div');
    card.className = 'thumb-card';
    card.draggable = true;
    card.dataset.index = String(index);

    card.addEventListener('dragstart', (e) => {
      state.dragSrcIndex = index;
      card.classList.add('is-dragging');
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(index)); }
    });
    card.addEventListener('dragend', () => {
      state.dragSrcIndex = null;
      card.classList.remove('is-dragging');
      el.ocrThumbList.querySelectorAll('.thumb-card').forEach((c) => c.classList.remove('is-drag-target'));
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (state.dragSrcIndex === null || state.dragSrcIndex === index) return;
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      card.classList.add('is-drag-target');
    });
    card.addEventListener('dragleave', () => card.classList.remove('is-drag-target'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('is-drag-target');
      if (state.dragSrcIndex === null || state.dragSrcIndex === index) return;
      const [moved] = state.ocrPages.splice(state.dragSrcIndex, 1);
      state.ocrPages.splice(index, 0, moved);
      state.dragSrcIndex = null;
      renderThumbnails();
      showToast('Pages reordered.');
    });

    const img = document.createElement('img');
    img.src = page.dataUrl;
    img.alt = `Note page ${index + 1}`;
    img.title = 'Click to view full-size';
    img.addEventListener('click', () => openImagePreview(page.dataUrl, `Page ${index + 1} — ${page.name}`));

    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'thumb-zoom';
    zoomBtn.setAttribute('aria-label', `View page ${index + 1} full size`);
    zoomBtn.title = 'View full size';
    zoomBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg>';
    zoomBtn.addEventListener('click', (e) => { e.stopPropagation(); openImagePreview(page.dataUrl, `Page ${index + 1} — ${page.name}`); });

    const label = document.createElement('span');
    label.className = 'thumb-label';
    label.textContent = `Page ${index + 1}`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'thumb-remove';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Remove page ${index + 1}`);
    removeBtn.addEventListener('click', (e) => { e.stopPropagation(); state.ocrPages.splice(index, 1); clearError(); renderThumbnails(); });

    card.append(img, zoomBtn, label, removeBtn);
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
      if (runId !== state.ocrRunId) return;
      state.ocrPages[i].text = text;
    }
    state.isConverting = false;
    goToStep(3);
  } catch (err) {
    if (runId !== state.ocrRunId) return;
    state.isConverting = false;
    const msg = err.name === 'TypeError'
      ? 'Could not reach the DocMadeSimple server. Please wait a moment and try again.'
      : err.message || 'OCR failed. Please try again.';
    goToStep(1);
    renderThumbnails();
    showError(msg);
    showToast('Conversion failed — see details above.');
  }
}
function formatCodeLines(raw) {
  let text = String(raw || '')
    .replace(/^```[a-zA-Z]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .replace(/\r\n/g, '\n')
    .trim();

  // If the model still mashed the code onto one or two giant lines, split on code boundaries
  const lines = text.split('\n');
  const looksCollapsed = lines.length <= 3 && text.length > 120;
  if (looksCollapsed) {
    text = text
      .replace(/;\s*/g, ';\n')
      .replace(/\{\s*/g, ' {\n')
      .replace(/\}\s*/g, '\n}\n')
      .replace(/\b(case\s+[^:\n]+:|default\s*:)\s*/g, '\n$1\n')
      .replace(/\n{3,}/g, '\n\n');
  }

  // Re-indent braces cleanly
  let indent = 0;
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .map((line) => {
      if (line.startsWith('}')) indent = Math.max(0, indent - 1);
      const out = `${'  '.repeat(indent)}${line}`;
      if (line.endsWith('{')) indent += 1;
      return out;
    })
    .join('\n');
}

async function extractTextFromPage(page) {
  const blob = await new Promise((resolve) => page.sourceCanvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Could not prepare image for upload.');
  const formData = new FormData();
  formData.append('image', blob, page.name || 'note.jpg');
  formData.append('mode', state.lineMode === 'preserve' ? 'code' : 'handwriting');
  formData.append('line_mode', state.lineMode);

  const res = await fetch(CONFIG.OCR_API_URL, { method: 'POST', body: formData });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || `OCR server returned HTTP ${res.status}.`);

  const text = data.text || '';
  return state.lineMode === 'preserve' ? formatCodeLines(text) : text;
}

async function extractTextFromPage(page) {
  const blob = await new Promise((resolve) => page.sourceCanvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Could not prepare image for upload.');
  const formData = new FormData();
  formData.append('image', blob, page.name || 'note.jpg');
  formData.append('mode', state.lineMode === 'preserve' ? 'code' : 'handwriting');
  formData.append('line_mode', state.lineMode);

  const res = await fetch(CONFIG.OCR_API_URL, { method: 'POST', body: formData });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || `OCR server returned HTTP ${res.status}.`);
  return data.text || '';
  const text = data.text || '';
  return state.lineMode === 'preserve' ? formatCodeLines(text) : text;

}

function renderReviewStep() {
  const page = state.ocrPages[state.ocrActiveIndex];
  if (!page) return;
  const isCode = state.lineMode === 'preserve';
  el.ocrRefImg.src = page.dataUrl;
  el.ocrRefImg.title = 'Click to view full-size';
  el.ocrTextarea.classList.toggle('is-code-mode', isCode);
  el.ocrTextarea.value = page.text;
  el.ocrPageLabel.textContent = state.ocrPages.length > 1
    ? `Page ${state.ocrActiveIndex + 1} of ${state.ocrPages.length}`
    : 'Page 1';
  updateWordCount();

  const showStrip = state.ocrPages.length > 1;
  el.ocrRefThumbs.hidden = !showStrip;
  el.ocrRefThumbs.innerHTML = '';
  if (showStrip) {
    state.ocrPages.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mini-thumb${idx === state.ocrActiveIndex ? ' is-active' : ''}`;
      btn.setAttribute('aria-label', `Review page ${idx + 1}`);
      btn.addEventListener('click', () => { saveCurrentEdit(); state.ocrActiveIndex = idx; renderReviewStep(); });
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
    setTimeout(() => { el.ocrCopyLabel.textContent = 'Copy Text'; }, 1500);
  } catch { showToast('Could not copy text.'); }
}

function getExportSections() {
  const texts = state.ocrPages.map((p) => p.text.trim());
  if (state.combinePages && texts.length > 1) return [texts.filter(Boolean).join('\n\n')];
  return texts;
}

function renderExportStep() {
  const isMultiPhoto = state.ocrPages.length > 1;
  el.ocrLayoutBar.hidden = !isMultiPhoto;
  el.ocrLayoutBtns.forEach((btn) => btn.classList.toggle('is-active', (btn.dataset.layout === 'combine') === state.combinePages));
  if (isMultiPhoto) {
    el.ocrLayoutHint.textContent = state.combinePages
      ? 'Combined into one continuous flow — exports as 1 page if it fits.'
      : 'Each photo starts on a new page.';
  }
  el.ocrExportPreview.classList.toggle('is-code-mode', state.lineMode === 'preserve');
  const sections = getExportSections();
  const preview = sections.map((text, i) => (sections.length > 1 ? `--- Page ${i + 1} ---\n${text}` : text)).join('\n\n');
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

function exportAsPdf() {
  const sections = getExportSections();
  const fontClass = state.exportFontSize === 'default' ? '' : ` font-${state.exportFontSize}`;
  const codeClass = state.lineMode === 'preserve' ? ' is-code-mode' : '';

  el.printRoot.innerHTML = sections
    .map((text, i) => {
      const heading = sections.length > 1
        ? `<div class="print-page-label">DocMadeSimple &middot; © 2026 All rights reserved. &middot; Page ${i + 1} of ${sections.length}</div>`
        : `<div class="print-page-label">DocMadeSimple &middot; © 2026 All rights reserved.</div>`;
      return `<div class="print-text-page${fontClass}${codeClass}">${heading}${escapeHtml(text)}</div>`;
    })
    .join('');

  requestAnimationFrame(() => window.print());
}

function renderTextToCanvases(text) {
  const sizeSpec = EXPORT_FONT_SIZES[state.exportFontSize] || EXPORT_FONT_SIZES.default;
  const isCode = state.lineMode === 'preserve';
  const width = 1240;
  const height = 1754;
  const padX = 110;
  const padTop = 156;
  const padBottom = 110;
  const lineHeight = sizeSpec.lineHeight;
  const maxLineWidth = width - padX * 2;
  const maxLinesPerPage = Math.floor((height - padTop - padBottom) / lineHeight);
  const bodyFont = isCode
    ? `${Math.max(20, sizeSpec.jpgPx - 4)}px ui-monospace, Menlo, Consolas, monospace`
    : `${sizeSpec.jpgPx}px Georgia, "Times New Roman", serif`;

  const measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = bodyFont;

  const wrappedLines = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { wrappedLines.push(''); continue; }
    if (isCode) {
      // Preserve exact leading indentation and wrap only if a line exceeds page width
      const indentMatch = para.match(/^\s*/);
      const indent = indentMatch ? indentMatch[0] : '';
      let line = indent;
      const tokens = para.slice(indent.length).split(' ');
      for (const word of tokens) {
        const candidate = line === indent ? `${indent}${word}` : `${line} ${word}`;
        if (measureCtx.measureText(candidate).width > maxLineWidth && line !== indent) {
          wrappedLines.push(line);
          line = `${indent}  ${word}`;
        } else {
          line = candidate;
        }
      }
      if (line) wrappedLines.push(line);
    } else {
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
  }

  const chunks = [];
  for (let i = 0; i < wrappedLines.length; i += maxLinesPerPage) chunks.push(wrappedLines.slice(i, i + maxLinesPerPage));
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
    ctx.font = bodyFont;
    lines.forEach((line, idx) => {
      if (line) ctx.fillText(line, padX, padTop + idx * lineHeight);
    });

    ctx.fillStyle = '#64748b';
    ctx.font = '20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const footerText = 'DocMadeSimple · © 2026 All rights reserved.';
    const fw = ctx.measureText(footerText).width;
    ctx.fillText(footerText, (width - fw) / 2, height - 48);

    return canvas;
  });
}

function exportAsJpg() {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const allCanvases = [];
  getExportSections().forEach((text) => allCanvases.push(...renderTextToCanvases(text)));

  const isMulti = allCanvases.length > 1;
  allCanvases.forEach((canvas, i) => {
    if (isMulti) {
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#64748b';
      ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const label = `Page ${i + 1} of ${allCanvases.length}`;
      ctx.fillText(label, canvas.width - 110 - ctx.measureText(label).width, 74);
    }
    const filename = isMulti
      ? `docmadesimple-notes-page-${i + 1}-${dateStamp}.jpg`
      : `docmadesimple-notes-${dateStamp}.jpg`;
    setTimeout(() => {
      canvas.toBlob((blob) => { if (blob) downloadBlob(blob, filename); }, 'image/jpeg', 0.92);
    }, i * 180);
  });

  showToast(isMulti ? `Downloading ${allCanvases.length} JPG images...` : 'Downloaded JPG image.');
}

function escapeHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
  toastTimer = setTimeout(() => { el.toast.hidden = true; }, 2400);
}

function bindEvents() {
  el.brandHomeBtn.addEventListener('click', () => showView('home'));
  el.aboutBackHomeBtn.addEventListener('click', () => showView('home'));
  el.startOcrBtn.addEventListener('click', () => showView('ocr'));

  el.menuToggleBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
  el.menuHomeBtn.addEventListener('click', () => showView('home'));
  el.menuAboutBtn.addEventListener('click', () => showView('about'));
  el.themeToggle.addEventListener('click', toggleTheme);
  el.accentBtns.forEach((btn) => btn.addEventListener('click', () => applyAccent(btn.dataset.accentBtn)));

  document.addEventListener('click', (e) => {
    if (!el.dropdownMenu.hidden && !el.menuWrapper.contains(e.target)) closeMenu();
  });

  el.ocrUploadBtn.addEventListener('click', () => el.ocrFileInput.click());
  el.ocrFileInput.addEventListener('change', (e) => {
    if (e.target.files?.length) handleFiles(e.target.files);
    e.target.value = '';
  });
  el.ocrCameraBtn.addEventListener('click', openCamera);
  el.ocrLineModeBtns.forEach((btn) => btn.addEventListener('click', () => setLineMode(btn.dataset.lineMode)));
  setupDropZone();
  el.ocrConvertBtn.addEventListener('click', runOcrConversion);

  el.ocrRefImg.addEventListener('click', () => {
    const page = state.ocrPages[state.ocrActiveIndex];
    if (page) openImagePreview(page.dataUrl, `Page ${state.ocrActiveIndex + 1} — ${page.name}`);
  });
  el.ocrTextarea.addEventListener('input', () => { saveCurrentEdit(); updateWordCount(); });
  el.ocrBackTo1.addEventListener('click', () => { saveCurrentEdit(); goToStep(1); renderThumbnails(); });
  el.ocrCopyBtn.addEventListener('click', copyText);
  el.ocrToExportBtn.addEventListener('click', () => { saveCurrentEdit(); goToStep(4); });

  el.ocrExportFontBtns.forEach((btn) => btn.addEventListener('click', () => setExportFontSize(btn.dataset.exportFont)));
  el.ocrLayoutBtns.forEach((btn) => btn.addEventListener('click', () => {
    state.combinePages = btn.dataset.layout === 'combine';
    renderExportStep();
  }));
  el.ocrExportPdfBtn.addEventListener('click', exportAsPdf);
  el.ocrExportJpgBtn.addEventListener('click', exportAsJpg);
  el.ocrBackTo3.addEventListener('click', () => goToStep(3));
  el.ocrStartOverBtn.addEventListener('click', resetAndGoHome);

  window.addEventListener('afterprint', () => { el.printRoot.innerHTML = ''; });

  el.previewCloseBtn.addEventListener('click', closeImagePreview);
  el.previewModal.addEventListener('click', (e) => { if (e.target === el.previewModal) closeImagePreview(); });

  el.cameraCloseBtn.addEventListener('click', closeCamera);
  el.cameraCancelBtn.addEventListener('click', closeCamera);
  el.captureBtn.addEventListener('click', captureCameraPhoto);
  el.cameraModal.addEventListener('click', (e) => { if (e.target === el.cameraModal) closeCamera(); });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!el.previewModal.hidden) closeImagePreview();
      if (!el.cameraModal.hidden) closeCamera();
      if (!el.dropdownMenu.hidden) closeMenu();
    }
  });
}

try { applyAccent(localStorage.getItem(CONFIG.ACCENT_KEY) || 'teal'); } catch (err) { applyAccent('teal'); }
setExportFontSize('default');
setLineMode('reflow');
syncThemeLabel();
bindEvents();
showView('home');
