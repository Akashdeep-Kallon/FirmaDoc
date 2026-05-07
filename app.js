/* ============================================================
   FirmaDoc — app.js
   Full PDF signature tool:
   - PDF.js for rendering pages + thumbnails
   - pdf-lib for embedding signatures into real PDF
   - Draggable/resizable signature overlays per page
   ============================================================ */

'use strict';

/* ── PDF.js worker ── */
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

/* ── State ── */
const state = {
  pdfDoc: null,          // pdf.js document
  pdfBytes: null,        // original ArrayBuffer for pdf-lib
  fileName: 'documento', // base name without extension
  totalPages: 0,
  currentPage: 1,
  renderScale: 1.6,      // scale for main canvas
  thumbScale: 0.18,      // scale for thumbnails
  sigDataURL: null,      // current signature as data URL
  sigMode: 'draw',       // 'draw' | 'upload' | 'text'
  selectedFont: 'Dancing Script',
  // Map: pageNumber -> Array of { id, x, y, w, h } (in PDF coords)
  signatures: {},
  // Map: pageNumber -> canvas snapshot used by thumbnails
  thumbCanvases: {},
  nextSigId: 1,
};

/* ── DOM refs ── */
const $ = id => document.getElementById(id);
const pageCanvas   = $('page-canvas');
const pageCtx      = pageCanvas.getContext('2d');
const pageWrapper  = $('page-wrapper');
const sigCanvas    = $('sig-canvas');
const sigCtx       = sigCanvas.getContext('2d');

/* ── Initialise ── */
document.addEventListener('DOMContentLoaded', () => {
  initUpload();
  initSigDraw();
  initTextSig();
  loadFontLinks();
});

/* ============================================================
   STEP 1 — Upload PDF
   ============================================================ */
function initUpload() {
  const input   = $('pdf-input');
  const dropZone = $('drop-zone');

  input.addEventListener('change', e => handlePDFFile(e.target.files[0]));

  dropZone.addEventListener('dragover', e => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type === 'application/pdf') handlePDFFile(file);
    else alert('Por favor sube un archivo PDF.');
  });
}

async function handlePDFFile(file) {
  if (!file) return;
  state.fileName = file.name.replace(/\.pdf$/i, '');

  const arrayBuffer = await file.arrayBuffer();
  state.pdfBytes = arrayBuffer.slice(0); // keep original bytes

  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  state.pdfDoc = await loadingTask.promise;
  state.totalPages = state.pdfDoc.numPages;

  // Show file info
  $('file-name-display').textContent = file.name;
  $('file-pages-display').textContent = `${state.totalPages} páginas`;
  $('file-info').style.display = 'flex';

  // Move to step 2
  $('section-sig').classList.remove('hidden');
  $('section-sig').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ============================================================
   STEP 2 — Create Signature
   ============================================================ */

/* ── Drawing ── */
let drawing = false, lastX = 0, lastY = 0, hasSigContent = false;

function initSigDraw() {
  const getPos = e => {
    const r = sigCanvas.getBoundingClientRect();
    const src = e.touches ? e.touches[0] : e;
    const scaleX = sigCanvas.width  / r.width;
    const scaleY = sigCanvas.height / r.height;
    return [(src.clientX - r.left) * scaleX, (src.clientY - r.top) * scaleY];
  };

  const start = e => {
    drawing = true;
    [lastX, lastY] = getPos(e);
    e.preventDefault();
  };
  const move = e => {
    if (!drawing) return;
    e.preventDefault();
    const [x, y] = getPos(e);
    sigCtx.strokeStyle = $('pen-color').value;
    sigCtx.lineWidth   = +$('pen-size').value;
    sigCtx.lineCap     = 'round';
    sigCtx.lineJoin    = 'round';
    sigCtx.beginPath();
    sigCtx.moveTo(lastX, lastY);
    sigCtx.lineTo(x, y);
    sigCtx.stroke();
    [lastX, lastY] = [x, y];
    hasSigContent = true;
    $('sig-canvas').nextElementSibling.classList.add('hidden');
  };
  const stop = () => { drawing = false; };

  sigCanvas.addEventListener('mousedown', start);
  sigCanvas.addEventListener('mousemove', move);
  sigCanvas.addEventListener('mouseup',   stop);
  sigCanvas.addEventListener('mouseleave',stop);
  sigCanvas.addEventListener('touchstart', start, { passive: false });
  sigCanvas.addEventListener('touchmove',  move,  { passive: false });
  sigCanvas.addEventListener('touchend',   stop);

  $('pen-size').addEventListener('input', e => {
    $('pen-size-val').textContent = e.target.value + 'px';
  });
}

function clearSigCanvas() {
  sigCtx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
  hasSigContent = false;
  sigCanvas.nextElementSibling.classList.remove('hidden');
}

/* ── Signature image upload ── */
$('sig-img-input').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => {
    state.sigDataURL = ev.target.result;
    const preview = $('sig-preview-img');
    preview.src = ev.target.result;
    preview.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
});

/* ── Text signature ── */
function initTextSig() {
  $('sig-text-input').addEventListener('input', renderTextSig);
}

function renderTextSig() {
  // rendered on confirm, just preview in font options
}

function selectFont(btn) {
  document.querySelectorAll('.font-opt').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.selectedFont = btn.dataset.font;
}

function loadFontLinks() {
  const fonts = ['Dancing+Script:wght@600', 'Great+Vibes', 'Satisfy', 'Pacifico'];
  const link = document.createElement('link');
  link.rel  = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${fonts.join('&family=')}&display=swap`;
  document.head.appendChild(link);
}

/* ── Tab switch ── */
function switchSigTab(tab) {
  state.sigMode = tab;
  ['draw','upload','text'].forEach(t => {
    $(`tab-${t}`).classList.toggle('active', t === tab);
    $(`content-${t}`).classList.toggle('hidden', t !== tab);
  });
}

/* ── Confirm signature ── */
async function confirmSignature() {
  if (state.sigMode === 'draw') {
    if (!hasSigContent) { alert('Por favor dibuja tu firma primero.'); return; }
    // Trim transparent edges
    state.sigDataURL = trimCanvas(sigCanvas);
  } else if (state.sigMode === 'upload') {
    if (!state.sigDataURL) { alert('Por favor sube una imagen de firma.'); return; }
  } else {
    const txt = $('sig-text-input').value.trim();
    if (!txt) { alert('Por favor escribe tu nombre.'); return; }
    state.sigDataURL = renderTextToDataURL(txt, state.selectedFont);
  }

  // Init editor
  await initEditor();
  $('section-editor').classList.remove('hidden');
  $('section-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Trim whitespace/transparency from canvas */
function trimCanvas(canvas) {
  const ctx  = canvas.getContext('2d');
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px   = data.data;
  let top = canvas.height, bot = 0, left = canvas.width, right = 0;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const a = px[(y * canvas.width + x) * 4 + 3];
      if (a > 10) {
        top  = Math.min(top, y);
        bot  = Math.max(bot, y);
        left = Math.min(left, x);
        right= Math.max(right, x);
      }
    }
  }
  if (top > bot) return canvas.toDataURL();
  const pad = 8;
  const w   = right - left + 1 + pad * 2;
  const h   = bot   - top  + 1 + pad * 2;
  const tmp = document.createElement('canvas');
  tmp.width  = w;
  tmp.height = h;
  tmp.getContext('2d').drawImage(canvas, left - pad, top - pad, w, h, 0, 0, w, h);
  return tmp.toDataURL('image/png');
}

/* Render text signature to data URL */
function renderTextToDataURL(text, fontFamily) {
  const tmp = document.createElement('canvas');
  tmp.width  = 500;
  tmp.height = 120;
  const ctx  = tmp.getContext('2d');
  ctx.clearRect(0, 0, 500, 120);
  ctx.font = `68px '${fontFamily}', cursive`;
  ctx.fillStyle = '#0f0e17';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width;
  if (w > 480) {
    const scale = 480 / w;
    ctx.font = `${Math.floor(68 * scale)}px '${fontFamily}', cursive`;
  }
  ctx.fillText(text, 10, 60);
  return trimCanvas(tmp);
}

/* ============================================================
   STEP 3 — Editor
   ============================================================ */
async function initEditor() {
  state.currentPage = 1;
  state.signatures  = {};
  await renderPage(state.currentPage);
  await buildThumbnails();
  updatePageNav();
  updatePlacedList();
}

/* ── Render main page ── */
async function renderPage(pageNum) {
  const page = await state.pdfDoc.getPage(pageNum);
  const vp   = page.getViewport({ scale: state.renderScale });

  pageCanvas.width  = vp.width;
  pageCanvas.height = vp.height;

  await page.render({ canvasContext: pageCtx, viewport: vp }).promise;

  // Remove old sig overlays
  pageWrapper.querySelectorAll('.sig-drag').forEach(el => el.remove());

  // Re-draw saved sigs for this page
  const sigs = state.signatures[pageNum] || [];
  sigs.forEach(sig => createSigElement(sig, true));
}

/* ── Build thumbnail strip ── */
async function buildThumbnails() {
  const strip = $('thumb-strip');
  strip.innerHTML = '';

  for (let i = 1; i <= state.totalPages; i++) {
    const page   = await state.pdfDoc.getPage(i);
    const vp     = page.getViewport({ scale: state.thumbScale });
    const canvas = document.createElement('canvas');
    canvas.width  = vp.width;
    canvas.height = vp.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    state.thumbCanvases[i] = canvas;

    const item = document.createElement('div');
    item.className = 'thumb-item' + (i === 1 ? ' active' : '');
    item.dataset.page = i;
    item.appendChild(canvas);

    const label = document.createElement('div');
    label.className = 'thumb-label';
    label.textContent = `Página ${i}`;
    item.appendChild(label);

    const dot = document.createElement('div');
    dot.className = 'thumb-sig-dot';
    item.appendChild(dot);

    item.addEventListener('click', () => goToPage(i));
    strip.appendChild(item);
  }
}

function updateThumbActive() {
  document.querySelectorAll('.thumb-item').forEach(el => {
    el.classList.toggle('active', +el.dataset.page === state.currentPage);
    el.classList.toggle('has-sig', !!(state.signatures[+el.dataset.page]?.length));
  });
}

/* ── Navigation ── */
async function goToPage(num) {
  if (num < 1 || num > state.totalPages) return;
  state.currentPage = num;
  await renderPage(num);
  updatePageNav();
  updateThumbActive();
}

async function changePage(delta) {
  await goToPage(state.currentPage + delta);
}

function updatePageNav() {
  $('page-current').textContent = state.currentPage;
  $('page-total').textContent   = state.totalPages;
  $('btn-prev').disabled = state.currentPage <= 1;
  $('btn-next').disabled = state.currentPage >= state.totalPages;
}

/* ============================================================
   Signature placement
   ============================================================ */
function addSigToCanvas() {
  if (!state.sigDataURL) return;

  // CSS pixels = visual size of canvas on screen
  const cssW = pageCanvas.offsetWidth  || pageCanvas.width;
  const cssH = pageCanvas.offsetHeight || pageCanvas.height;
  const wCSS = Math.round(cssW * 0.28);
  const xCSS = Math.round((cssW - wCSS) / 2);
  const yCSS = Math.round(cssH * 0.78);

  // Scale factor: canvas intrinsic pixels / CSS pixels
  const sx = pageCanvas.width  / cssW;
  const sy = pageCanvas.height / cssH;

  const sig = {
    id:   state.nextSigId++,
    page: state.currentPage,
    // Store in canvas-pixel space for PDF conversion
    x: xCSS * sx,
    y: yCSS * sy,
    w: wCSS * sx,
    h: null,
    // Keep CSS positions for placing the DOM overlay
    cssX: xCSS,
    cssY: yCSS,
    cssW: wCSS,
  };
  if (!state.signatures[state.currentPage]) state.signatures[state.currentPage] = [];
  state.signatures[state.currentPage].push(sig);

  createSigElement(sig, false);
  updateThumbActive();
  updatePlacedList();
}

function createSigElement(sig, isRestore) {
  const el  = document.createElement('div');
  el.className      = 'sig-drag';
  el.dataset.sigId  = sig.id;
  el.dataset.page   = sig.page;

  // Use CSS-pixel positions for DOM layout
  const cssW_canvas = pageCanvas.offsetWidth  || pageCanvas.width;
  const cssH_canvas = pageCanvas.offsetHeight || pageCanvas.height;
  const sx = pageCanvas.width  / cssW_canvas;
  const sy = pageCanvas.height / cssH_canvas;

  const cssX = sig.cssX !== undefined ? sig.cssX : sig.x / sx;
  const cssY = sig.cssY !== undefined ? sig.cssY : sig.y / sy;
  const cssW = sig.cssW !== undefined ? sig.cssW : sig.w / sx;

  el.style.left  = cssX + 'px';
  el.style.top   = cssY + 'px';
  el.style.width = cssW + 'px';

  const img = new Image();
  img.src = state.sigDataURL;
  img.onload = () => {
    const ratio = img.naturalHeight / img.naturalWidth;
    const cssH  = cssW * ratio;
    if (!sig.h) sig.h = cssH * sy;   // store in canvas-pixel space
    el.style.height = cssH + 'px';
  };
  el.appendChild(img);

  // Resize handle
  const handle = document.createElement('div');
  handle.className = 'drag-handle';
  el.appendChild(handle);

  // Delete button
  const del = document.createElement('div');
  del.className  = 'del-handle';
  del.textContent = '✕';
  del.addEventListener('click', e => {
    e.stopPropagation();
    removeSig(sig.id, sig.page);
    el.remove();
    updateThumbActive();
    updatePlacedList();
  });
  el.appendChild(del);

  pageWrapper.appendChild(el);
  makeDraggable(el, handle, sig);
}

function removeSig(id, page) {
  if (!state.signatures[page]) return;
  state.signatures[page] = state.signatures[page].filter(s => s.id !== id);
}

/* ── Draggable + resizable ── */
function makeDraggable(el, resizeHandle, sig) {
  let startX, startY, startL, startT, startW, startH;

  /* Drag */
  el.addEventListener('mousedown', e => {
    if (e.target === resizeHandle || e.target.classList.contains('del-handle')) return;
    startX = e.clientX; startY = e.clientY;
    startL = el.offsetLeft; startT = el.offsetTop;
    const onMove = e2 => {
      el.style.left = (startL + e2.clientX - startX) + 'px';
      el.style.top  = (startT + e2.clientY - startY) + 'px';
      syncSigState(el, sig);
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup',   onUp);
    e.preventDefault();
  });

  /* Touch drag */
  el.addEventListener('touchstart', e => {
    if (e.target === resizeHandle || e.target.classList.contains('del-handle')) return;
    const t0 = e.touches[0];
    startX = t0.clientX; startY = t0.clientY;
    startL = el.offsetLeft; startT = el.offsetTop;
    const onMove = e2 => {
      const t = e2.touches[0];
      el.style.left = (startL + t.clientX - startX) + 'px';
      el.style.top  = (startT + t.clientY - startY) + 'px';
      syncSigState(el, sig);
    };
    const onUp = () => { el.removeEventListener('touchmove', onMove); el.removeEventListener('touchend', onUp); };
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend',  onUp);
    e.preventDefault();
  }, { passive: false });

  /* Resize */
  resizeHandle.addEventListener('mousedown', e => {
    startX = e.clientX; startY = e.clientY;
    startW = el.offsetWidth; startH = el.offsetHeight;
    const onMove = e2 => {
      const nw = Math.max(30, startW + (e2.clientX - startX));
      const nh = Math.max(10, startH + (e2.clientY - startY));
      el.style.width  = nw + 'px';
      el.style.height = nh + 'px';
      syncSigState(el, sig);
    };
    const onUp = () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup',   onUp);
    e.stopPropagation();
    e.preventDefault();
  });
}

function syncSigState(el, sig) {
  // el.offsetLeft/Top are in CSS pixels (visual size of the wrapper).
  // pageCanvas may be displayed smaller than its intrinsic pixel size
  // (because max-width CSS shrinks it). We must store coords in
  // CANVAS pixels so the PDF conversion is always correct.
  const cssW = pageCanvas.offsetWidth  || pageCanvas.width;
  const cssH = pageCanvas.offsetHeight || pageCanvas.height;
  const pxW  = pageCanvas.width;
  const pxH  = pageCanvas.height;
  const sx   = pxW / cssW;
  const sy   = pxH / cssH;

  sig.x = el.offsetLeft  * sx;
  sig.y = el.offsetTop   * sy;
  sig.w = el.offsetWidth * sx;
  sig.h = el.offsetHeight * sy;
}

/* ── Placed signatures list ── */
function updatePlacedList() {
  const list = $('placed-list');
  list.innerHTML = '';
  let total = 0;
  Object.entries(state.signatures).forEach(([page, sigs]) => {
    sigs.forEach(sig => {
      total++;
      const item = document.createElement('div');
      item.className = 'placed-item';
      item.innerHTML = `<span class="placed-item-label">Pág. ${page} — Firma #${sig.id}</span>`;
      const btn = document.createElement('button');
      btn.className   = 'placed-item-del';
      btn.textContent = '✕';
      btn.title = 'Eliminar';
      btn.addEventListener('click', async () => {
        removeSig(sig.id, +page);
        if (+page === state.currentPage) {
          pageWrapper.querySelectorAll(`.sig-drag[data-sig-id="${sig.id}"]`).forEach(el => el.remove());
        }
        updateThumbActive();
        updatePlacedList();
      });
      item.appendChild(btn);
      list.appendChild(item);
    });
  });
  if (total === 0) {
    list.innerHTML = '<p class="empty-msg">Ninguna firma colocada aún.<br>Haz clic en el documento para añadir.</p>';
  }
}

/* ============================================================
   Generate signed PDF with pdf-lib
   ============================================================ */
async function generateSignedPDF() {
  const totalSigs = Object.values(state.signatures).reduce((a, b) => a + b.length, 0);
  if (totalSigs === 0) {
    alert('No has añadido ninguna firma. Haz clic en "Añadir firma a esta página" para posicionar tu firma.');
    return;
  }

  showLoading('Preparando el PDF…');

  try {
    // Load original PDF with pdf-lib
    const { PDFDocument } = PDFLib;
    const pdfDoc = await PDFDocument.load(state.pdfBytes);

    // Convert signature dataURL to Uint8Array
    const sigImageBytes = dataURLtoUint8Array(state.sigDataURL);
    const mimeType = getMimeFromDataURL(state.sigDataURL);
    let pdfImage;
    if (mimeType === 'image/png') {
      pdfImage = await pdfDoc.embedPng(sigImageBytes);
    } else {
      pdfImage = await pdfDoc.embedJpg(sigImageBytes);
    }

    const pages = pdfDoc.getPages();

    // For each page with signatures
    for (const [pageNumStr, sigs] of Object.entries(state.signatures)) {
      const pageIdx = parseInt(pageNumStr, 10) - 1;
      const pdfPage = pages[pageIdx];
      const { width: pdfW, height: pdfH } = pdfPage.getSize();

      // sig.x/y/w/h are stored in canvas-PIXEL space (intrinsic px, not CSS px).
      // The canvas was rendered at state.renderScale, so:
      //   canvas px = PDF pts * renderScale
      //   PDF pts   = canvas px / renderScale
      const RS = state.renderScale;

      for (const sig of sigs) {
        const sigW_pdf = sig.w / RS;
        const sigH_pdf = (sig.h || sig.w * 0.4) / RS;
        const sigX_pdf = sig.x / RS;
        // PDF coordinate origin is bottom-left; flip Y axis
        const sigY_pdf = pdfH - (sig.y / RS) - sigH_pdf;

        pdfPage.drawImage(pdfImage, {
          x:      sigX_pdf,
          y:      sigY_pdf,
          width:  sigW_pdf,
          height: sigH_pdf,
          opacity: 1,
        });
      }
    }

    showLoading('Guardando el PDF…');
    const pdfBytes = await pdfDoc.save();
    downloadBytes(pdfBytes, `${state.fileName}_firmado.pdf`, 'application/pdf');

  } catch (err) {
    console.error(err);
    alert('Error al generar el PDF: ' + err.message);
  } finally {
    hideLoading();
  }
}

/* ── Helpers ── */
function dataURLtoUint8Array(dataURL) {
  const base64 = dataURL.split(',')[1];
  const binary = atob(base64);
  const bytes  = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function getMimeFromDataURL(dataURL) {
  const match = dataURL.match(/^data:(image\/[a-z+]+);/);
  return match ? match[1] : 'image/png';
}

function downloadBytes(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function showLoading(msg) {
  $('loading-msg').textContent = msg || 'Procesando…';
  $('loading-overlay').classList.remove('hidden');
}

function hideLoading() {
  $('loading-overlay').classList.add('hidden');
}

/* ── Reset all ── */
function resetAll() {
  if (!confirm('¿Empezar de nuevo? Se perderán las firmas colocadas.')) return;
  state.pdfDoc     = null;
  state.pdfBytes   = null;
  state.sigDataURL = null;
  state.signatures = {};
  state.currentPage = 1;
  state.nextSigId   = 1;
  hasSigContent     = false;

  $('section-sig').classList.add('hidden');
  $('section-editor').classList.add('hidden');
  $('file-info').style.display = 'none';
  $('pdf-input').value = '';
  clearSigCanvas();
  $('sig-img-input').value = '';
  $('sig-preview-img').classList.add('hidden');
  $('sig-text-input').value = '';
  pageWrapper.querySelectorAll('.sig-drag').forEach(el => el.remove());
  $('thumb-strip').innerHTML = '';
  $('placed-list').innerHTML = '<p class="empty-msg">Ninguna firma colocada aún.<br>Haz clic en el documento para añadir.</p>';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
