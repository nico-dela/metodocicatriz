(function () {
  "use strict";

  let pdfFiles = [];
  let modal = null;
  let isOpen = false;
  let isMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent,
    );
  let currentLanguage = localStorage.getItem("language") || "es";

  // *** VARIABLE PARA CANCELAR LA CARGA ANTERIOR ***
  let currentLoadingTask = null;
  /** Se incrementa al cancelar o abrir otro PDF; invalida renders en curso. */
  let pdfLoadGeneration = 0;
  /** Renders pages 2..N only when their placeholder nears the viewport. */
  let pageObserver = null;

  // *** VARIABLE: Controlar si el selector está visible ***
  let isSelectorVisible = false;

  // *** VARIABLE: Controlar si el modal está inicializado ***
  let isModalInitialized = false;

  let pdfJsLoading = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (window.pdfjsLib) {
          resolve();
          return;
        }
        existing.addEventListener("load", function () {
          resolve();
        });
        existing.addEventListener("error", reject);
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = function () {
        resolve();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function withAssetVersion(path) {
    const version = window.CICATRIZ_ASSET_VERSION;
    return version ? path + "?v=" + version : path;
  }

  function ensurePdfViewerCss() {
    if (document.getElementById("pdf-viewer-css")) return;
    const link = document.createElement("link");
    link.id = "pdf-viewer-css";
    link.rel = "stylesheet";
    const isInSubdir = window.location.pathname.includes("/pages/");
    link.href = withAssetVersion(
      isInSubdir ? "../css/pdf-viewer.css" : "css/pdf-viewer.css",
    );
    document.head.appendChild(link);
  }

  function ensurePdfJs() {
    if (window.pdfjsLib) {
      if (!window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc =
          "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      }
      return Promise.resolve(window.pdfjsLib);
    }
    if (pdfJsLoading) return pdfJsLoading;
    pdfJsLoading = loadScript(
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    ).then(function () {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
      return window.pdfjsLib;
    });
    return pdfJsLoading;
  }

  function getPaths() {
    const isInSubdir = window.location.pathname.includes("/pages/");
    return {
      manifest: isInSubdir
        ? "../assets/pdfs/manifest.json"
        : "./assets/pdfs/manifest.json",
      assets: isInSubdir ? "../assets/pdfs/" : "./assets/pdfs/",
    };
  }

  function formatPdfDisplayName(filename) {
    let name = filename.replace(/\.pdf$/i, "");
    name = name.replace(/-/g, " ");
    name = name.replace(/[()]/g, " ");
    name = name
      .split(" ")
      .map((word) => {
        if (word.length > 0) {
          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        }
        return word;
      })
      .join(" ");
    return name;
  }

  function normalizePdfList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .map(function (entry) {
        if (typeof entry === "string") {
          return {
            file: entry,
            title: formatPdfDisplayName(entry),
            titleEs: formatPdfDisplayName(entry),
            titleEn: formatPdfDisplayName(entry),
            category: "cuerpo",
            tags: [],
          };
        }
        if (!entry || typeof entry !== "object") return null;
        const file =
          typeof entry.file === "string" && entry.file.trim()
            ? entry.file.trim()
            : "";
        if (!file || !/\.pdf$/i.test(file)) return null;
        const fallbackTitle = formatPdfDisplayName(file);
        return {
          file: file,
          title: entry.title || fallbackTitle,
          titleEs:
            entry.title_es || entry.titleEs || entry.title || fallbackTitle,
          titleEn:
            entry.title_en || entry.titleEn || entry.title || fallbackTitle,
          category: entry.category || "cuerpo",
          tags: Array.isArray(entry.tags) ? entry.tags.slice() : [],
        };
      })
      .filter(Boolean);
  }

  async function loadManifest() {
    const paths = getPaths();
    try {
      const response = await fetch(paths.manifest, { cache: "no-cache" });
      if (response.ok) {
        const data = await response.json();
        const raw = Array.isArray(data.processes)
          ? data.processes
          : data.pdfs || [];
        pdfFiles = normalizePdfList(raw);
      }
    } catch (error) {
      console.warn("No se pudo cargar el manifest de PDFs");
    }
  }

  function getTitleForFile(filename) {
    const entry = pdfFiles.find(function (e) {
      return e.file === filename;
    });
    if (!entry) return formatPdfDisplayName(filename);
    if (currentLanguage === "en") {
      return entry.titleEn || entry.title || formatPdfDisplayName(filename);
    }
    return entry.titleEs || entry.title || formatPdfDisplayName(filename);
  }

  function setPdfModalTitle(filename) {
    const el = document.getElementById("pdf-modal-title");
    if (el) {
      el.textContent = getTitleForFile(filename);
    }
  }

  function clearPdfModalTitle() {
    const el = document.getElementById("pdf-modal-title");
    if (el) el.textContent = "";
  }

  function createModal() {
    const existingOverlay = document.getElementById("pdf-modal-overlay");
    if (existingOverlay && !existingOverlay.querySelector(".pdf-modal-toolbar-actions")) {
      existingOverlay.remove();
    }

    // *** EVITAR DUPLICADOS: Si ya existe, solo configurar ***
    if (document.getElementById("pdf-modal-overlay")) {
      modal = document.getElementById("pdf-modal-overlay");

      // Configurar eventos si no están configurados
      setupModalEvents();
      setupSelectorEvents();
      setupLanguageListener();

      isModalInitialized = true;
      return;
    }

    const modalHTML = `
      <div id="pdf-modal-overlay" class="pdf-modal-overlay" style="display: none;" role="dialog" aria-modal="true" aria-labelledby="pdf-modal-title">
        <header class="pdf-modal-toolbar">
          <p id="pdf-modal-title" class="pdf-modal-title" aria-live="polite"></p>
          <div class="pdf-modal-toolbar-actions">
            <button type="button" class="pdf-selector-toggle" title="Mapa de procesos" aria-label="Mapa de procesos">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
                <path d="M12 7.5V10M10.5 13.4L7.3 16.3M13.5 13.4L16.7 16.3"/>
                <circle cx="12" cy="5" r="2.5"/>
                <circle cx="12" cy="12" r="2"/>
                <circle cx="5.5" cy="18" r="2.5"/>
                <circle cx="18.5" cy="18" r="2.5"/>
              </svg>
            </button>
            <button type="button" class="pdf-modal-close" aria-label="Cerrar">&times;</button>
          </div>
        </header>
        <div id="pdf-modal-content"></div>
        
        <!-- Selector de PDFs (inicialmente oculto) -->
        <div class="pdf-selector-overlay">
          <div class="pdf-selector-container">
            <div class="pdf-selector-header">
              <h3 
                data-es="Archivo de procesos disponibles" 
                data-en="Available process archive"
              >
                Archivo de procesos disponibles
              </h3>
              <button type="button" class="pdf-selector-close" aria-label="Cerrar">&times;</button>
            </div>
            <div class="pdf-selector-list" id="pdf-selector-list">
              <!-- Los PDFs se cargarán aquí dinámicamente -->
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.insertAdjacentHTML("beforeend", modalHTML);

    modal = document.getElementById("pdf-modal-overlay");

    // *** CONFIGURAR TODOS LOS EVENTOS ***
    setupModalEvents();
    setupSelectorEvents();
    setupLanguageListener();

    isModalInitialized = true;

    if (window.pdfjsLib && !window.pdfjsLib.GlobalWorkerOptions.workerSrc) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }
  }

  // *** FUNCIÓN SEPARADA: Configurar eventos del modal principal ***
  function setupModalEvents() {
    if (!modal) return;

    const closeBtn = modal.querySelector(".pdf-modal-close");
    if (closeBtn) {
      // Remover listeners anteriores para evitar duplicados
      closeBtn.replaceWith(closeBtn.cloneNode(true));
      modal
        .querySelector(".pdf-modal-close")
        .addEventListener("click", closeModal);
    }

    // Remover y re-añadir listener del overlay
    modal.removeEventListener("click", handleOverlayClick);
    modal.addEventListener("click", handleOverlayClick);
  }

  function handleOverlayClick(e) {
    if (e.target === modal) closeModal();
  }

  // *** FUNCIÓN SEPARADA: Configurar eventos del selector ***
  function setupSelectorEvents() {
    const selectorToggle = document.querySelector(".pdf-selector-toggle");
    const selectorClose = document.querySelector(".pdf-selector-close");
    const selectorOverlay = document.querySelector(".pdf-selector-overlay");

    if (selectorToggle) {
      selectorToggle.replaceWith(selectorToggle.cloneNode(true));
      document
        .querySelector(".pdf-selector-toggle")
        .addEventListener("click", togglePdfSelector);
    }

    if (selectorClose) {
      selectorClose.replaceWith(selectorClose.cloneNode(true));
      document
        .querySelector(".pdf-selector-close")
        .addEventListener("click", closePdfSelector);
    }

    if (selectorOverlay) {
      selectorOverlay.removeEventListener("click", handleSelectorOverlayClick);
      selectorOverlay.addEventListener("click", handleSelectorOverlayClick);
    }
  }

  function handleSelectorOverlayClick(e) {
    if (e.target === document.querySelector(".pdf-selector-overlay")) {
      closePdfSelector();
    }
  }

  // *** FUNCIÓN: Configurar listener de idioma ***
  function setupLanguageListener() {
    // Actualizar currentLanguage
    currentLanguage = localStorage.getItem("language") || "es";

    // Escuchar cambios en localStorage
    window.addEventListener("storage", function (e) {
      if (e.key === "language") {
        currentLanguage = e.newValue || "es";
        updateSelectorLanguage();
      }
    });

    // Inicializar con el idioma actual
    updateSelectorLanguage();
  }

  // *** FUNCIÓN: Actualizar idioma del selector ***
  function updateSelectorLanguage() {
    const selectorTitle = document.querySelector(".pdf-selector-header h3");
    if (!selectorTitle) return;

    const text = selectorTitle.getAttribute(`data-${currentLanguage}`);
    if (text) {
      selectorTitle.textContent = text;
    }

    // Actualizar título del botón
    const selectorToggle = document.querySelector(".pdf-selector-toggle");
    if (selectorToggle) {
      const toggleTitle =
        currentLanguage === "es" ? "Mapa de procesos" : "Process map";
      selectorToggle.title = toggleTitle;
      selectorToggle.setAttribute("aria-label", toggleTitle);
    }
  }

  // *** FUNCIONES PARA EL SELECTOR DE PDFs ***
  function togglePdfSelector() {
    openProcessMapFromToggle();
  }

  /** Botón de la barra → mapa de procesos (PoC), en lugar del listado archivo. */
  function openProcessMapFromToggle() {
    closePdfSelector();

    const graphAlreadyOpen =
      window.ProcessGraph &&
      typeof window.ProcessGraph.isOpen === "function" &&
      window.ProcessGraph.isOpen();

    closeModal();

    if (graphAlreadyOpen) {
      document.body.style.overflow = "hidden";
      return;
    }

    ensureProcessGraph().then(function () {
      if (window.ProcessGraph && typeof window.ProcessGraph.open === "function") {
        window.ProcessGraph.open();
      }
    });
  }

  function ensureProcessGraph() {
    if (window.ProcessGraph && typeof window.ProcessGraph.open === "function") {
      return Promise.resolve();
    }
    if (!document.getElementById("process-graph-css")) {
      const link = document.createElement("link");
      link.id = "process-graph-css";
      link.rel = "stylesheet";
      const isInSubdir = window.location.pathname.includes("/pages/");
      link.href = withAssetVersion(
        isInSubdir ? "../css/process-graph.css" : "css/process-graph.css",
      );
      document.head.appendChild(link);
    }
    return loadScript(
      withAssetVersion(
        (window.location.pathname.includes("/pages/") ? "../" : "") +
          "js/process-graph.js",
      ),
    );
  }

  function openPdfSelector() {
    const selectorOverlay = document.querySelector(".pdf-selector-overlay");
    const selectorList = document.getElementById("pdf-selector-list");

    if (!selectorOverlay || !selectorList) return;

    // *** ACTUALIZAR IDIOMA ANTES DE MOSTRAR ***
    currentLanguage = localStorage.getItem("language") || "es";
    updateSelectorLanguage();

    // Limpiar lista anterior
    selectorList.innerHTML = "";

    pdfFiles.forEach(function (entry, index) {
      const listItem = document.createElement("div");
      listItem.className = "pdf-selector-item";
      listItem.dataset.pdfFile = entry.file;
      const localizedTitle = getTitleForFile(entry.file);

      listItem.innerHTML = `
        <span class="pdf-selector-number">${index + 1}</span>
        <span class="pdf-selector-name">${localizedTitle}</span>
      `;

      listItem.addEventListener("click", function () {
        const file = this.dataset.pdfFile;
        openPdf(file);
        closePdfSelector();
      });

      selectorList.appendChild(listItem);
    });

    // Mostrar selector
    selectorOverlay.classList.add("active");
    isSelectorVisible = true;
  }

  function closePdfSelector() {
    const selectorOverlay = document.querySelector(".pdf-selector-overlay");
    if (selectorOverlay) {
      selectorOverlay.classList.remove("active");
      isSelectorVisible = false;
    }
  }

  async function loadPdfInModal(pdfUrl) {
    const content = document.getElementById("pdf-modal-content");
    if (!content) return;

    currentLanguage = localStorage.getItem("language") || "es";
    const gen = pdfLoadGeneration;
    const loadingText = currentLanguage === "en" ? "Loading…" : "Cargando…";

    content.innerHTML =
      '<div class="pdf-loading" role="status" aria-live="polite"><span class="pdf-loading-text">' +
      loadingText +
      "</span></div>";

    try {
      if (!window.pdfjsLib) {
        throw new Error("PDF.js no disponible");
      }

      if (currentLoadingTask) {
        try {
          currentLoadingTask.destroy();
        } catch (e) {}
        currentLoadingTask = null;
      }

      // Range requests: fetch only the bytes needed for the pages being rendered.
      const loadingTask = window.pdfjsLib.getDocument({
        url: pdfUrl,
        disableAutoFetch: true,
        disableStream: true,
        rangeChunkSize: 262144,
      });
      currentLoadingTask = loadingTask;

      const pdfDoc = await loadingTask.promise;

      if (gen !== pdfLoadGeneration) {
        return;
      }

      content.innerHTML = "";
      await renderPagesLazily(pdfDoc, content, gen);
    } catch (error) {
      if (error.name === "AbortError" || error.message.includes("destroy")) {
        return;
      }
      const errorText = currentLanguage === "en" ? "Error" : "Error";
      content.innerHTML = `<p style="color: white; text-align: center; padding: 20px;">${errorText}</p>`;
    }
  }

  function getModalRenderScale(page) {
    const viewport = page.getViewport({ scale: 1 });
    const originalWidth = viewport.width;

    if (!isMobile) {
      return (window.innerWidth - 100) / originalWidth;
    }
    if (originalWidth > viewport.height) {
      return 0.9;
    }
    const containerWidth = window.innerWidth - 20;
    return Math.max((containerWidth * 0.9) / originalWidth, 0.7);
  }

  function disconnectPageObserver() {
    if (pageObserver) {
      pageObserver.disconnect();
      pageObserver = null;
    }
  }

  /** Empty page box sized like page 1 so the scrollbar is stable before pages render. */
  function createPageSlot(pageNum, size) {
    const slot = document.createElement("div");
    slot.className = "pdf-page-container";
    slot.dataset.pageNum = String(pageNum);
    slot.style.width = size.width + "px";
    slot.style.aspectRatio = size.width + " / " + size.height;
    return slot;
  }

  function observePageSlots(pdfDoc, slots, container, gen) {
    disconnectPageObserver();
    pageObserver = new IntersectionObserver(
      function (entries, observer) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          observer.unobserve(entry.target);
          renderPageForMobileQuality(
            pdfDoc,
            Number(entry.target.dataset.pageNum),
            container,
            gen,
            entry.target,
          );
        });
      },
      { rootMargin: "150% 0px" },
    );
    slots.forEach(function (slot) {
      pageObserver.observe(slot);
    });
  }

  /** Page 1 renders right away; the rest render as they approach the viewport. */
  async function renderPagesLazily(pdfDoc, container, gen) {
    const firstPage = await pdfDoc.getPage(1);
    if (gen !== pdfLoadGeneration) return;

    const size = firstPage.getViewport({
      scale: getModalRenderScale(firstPage),
    });
    const slots = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const slot = createPageSlot(pageNum, size);
      container.appendChild(slot);
      slots.push(slot);
    }

    await renderPageForMobileQuality(pdfDoc, 1, container, gen, slots[0]);
    if (gen !== pdfLoadGeneration) return;
    observePageSlots(pdfDoc, slots.slice(1), container, gen);
  }

  async function renderPageForMobileQuality(
    pdfDoc,
    pageNum,
    container,
    gen,
    slot,
  ) {
    try {
      const page = await pdfDoc.getPage(pageNum);
      if (gen !== pdfLoadGeneration) {
        return;
      }
      const renderViewport = page.getViewport({
        scale: getModalRenderScale(page),
      });

      const pageDiv = slot || document.createElement("div");
      pageDiv.className = "pdf-page-container";

      const canvas = document.createElement("canvas");

      const outputScale = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(renderViewport.width * outputScale);
      const h = Math.floor(renderViewport.height * outputScale);
      canvas.width = w;
      canvas.height = h;

      canvas.style.width = renderViewport.width + "px";
      canvas.style.height = "auto";
      canvas.style.maxWidth = "100%";

      const ctx = canvas.getContext("2d");

      if (outputScale !== 1) {
        ctx.scale(outputScale, outputScale);
      }

      await page
        .render({
          canvasContext: ctx,
          viewport: renderViewport,
          background: "rgb(255, 255, 255)",
        })
        .promise;

      if (gen !== pdfLoadGeneration) {
        return;
      }

      const wrapped =
        typeof window.wrapCanvasForPdfLinks === "function"
          ? window.wrapCanvasForPdfLinks(canvas)
          : { wrap: canvas, linkLayer: null };
      if (wrapped.linkLayer && typeof window.attachPdfLinkAnnotations === "function") {
        try {
          await window.attachPdfLinkAnnotations(
            page,
            wrapped.linkLayer,
            renderViewport,
          );
        } catch (e) {
          console.warn("Capa de enlaces PDF (pág. " + pageNum + "):", e);
        }
      }
      if (gen !== pdfLoadGeneration) {
        return;
      }

      pageDiv.appendChild(wrapped.wrap);
      if (slot) {
        slot.style.width = "";
        slot.style.aspectRatio = "";
      } else {
        container.appendChild(pageDiv);
      }
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }
      console.error("Error renderizando PDF pág. " + pageNum + ":", error);
      markPageFailed(slot, gen);
    }
  }

  /** PDF.js caches a failed page, so a retry on this document cannot succeed: say so instead of a blank box. */
  function markPageFailed(slot, gen) {
    if (!slot || gen !== pdfLoadGeneration) return;
    slot.classList.add("pdf-page-error");
    slot.textContent =
      currentLanguage === "en"
        ? "This page could not be loaded. Reopen the document to try again."
        : "No se pudo cargar esta página. Volvé a abrir el documento para reintentar.";
  }

  function openPdf(pdfFile) {
    // *** ASEGURARSE QUE EL MODAL ESTÉ INICIALIZADO ***
    if (!isModalInitialized) {
      createModal();
    }

    if (!modal) return;

    const paths = getPaths();
    const pdfUrl = paths.assets + pdfFile;

    // *** PRIMERO CERRAR CUALQUIER CARGA ANTERIOR ***
    cancelCurrentLoad();

    ensurePdfViewerCss();
    modal.style.display = "block";
    document.body.style.overflow = "hidden";
    isOpen = true;

    closePdfSelector();

    currentLanguage = localStorage.getItem("language") || "es";

    setPdfModalTitle(pdfFile);

    ensurePdfJs()
      .then(function () {
        return loadPdfInModal(pdfUrl);
      })
      .catch(function (err) {
        console.error("Error cargando PDF.js", err);
        const content = document.getElementById("pdf-modal-content");
        if (content) {
          content.innerHTML =
            '<p style="color: white; text-align: center; padding: 20px;">Error</p>';
        }
      });
  }

  // *** FUNCIÓN PARA CANCELAR CARGA ACTUAL ***
  function cancelCurrentLoad() {
    pdfLoadGeneration++;
    disconnectPageObserver();

    if (currentLoadingTask) {
      try {
        currentLoadingTask.destroy();
      } catch (e) {}
      currentLoadingTask = null;
    }

    const content = document.getElementById("pdf-modal-content");
    if (content) {
      content.innerHTML = "";
    }
  }

  function openRandomPdf() {
    if (pdfFiles.length === 0) {
      console.warn("No hay PDFs disponibles");
      return;
    }
    const randomIndex = Math.floor(Math.random() * pdfFiles.length);
    openPdf(pdfFiles[randomIndex].file);
  }

  function closeModal() {
    if (!modal) return;

    // *** CANCELAR CARGA AL CERRAR ***
    cancelCurrentLoad();

    // *** CERRAR SELECTOR SI ESTÁ ABIERTO ***
    closePdfSelector();

    modal.style.display = "none";
    var graphOpen =
      window.ProcessGraph &&
      window.ProcessGraph.isOpen &&
      window.ProcessGraph.isOpen();
    document.body.style.overflow = graphOpen ? "hidden" : "";
    isOpen = false;

    clearPdfModalTitle();

    setTimeout(() => {
      const content = document.getElementById("pdf-modal-content");
      if (content) content.innerHTML = "";
    }, 300);
  }

  function bindPdfLinks() {
    document
      .querySelectorAll('a[href*="pdf-viewer.html"]')
      .forEach(function (link) {
        link.addEventListener("click", function (e) {
          e.preventDefault();
          const href = this.getAttribute("href");
          const queryString = href.split("?")[1];
          if (queryString) {
            const urlParams = new URLSearchParams(queryString);
            const pdfFile = urlParams.get("pdf");
            if (pdfFile) openPdf(pdfFile);
          }
        });
      });
  }

  function bindRandomButton() {
    const button = document.getElementById("random-pdf-btn");
    if (button) {
      // *** LIMPIAR EVENTOS ANTERIORES PARA EVITAR DUPLICADOS ***
      button.replaceWith(button.cloneNode(true));
      const newButton = document.getElementById("random-pdf-btn");

      const warmPdfAssets = function () {
        ensurePdfViewerCss();
        // Start pdf.js download on intent, without blocking first paint
        ensurePdfJs().catch(function () {});
      };
      newButton.addEventListener("pointerenter", warmPdfAssets, {
        once: true,
      });
      newButton.addEventListener("focus", warmPdfAssets, { once: true });

      newButton.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openRandomPdf();
      });
    } else {
      console.warn("No se encontró el botón random-pdf-btn");
    }
  }

  function handleKeydown(e) {
    if (e.key === "Escape" && isOpen) {
      if (isSelectorVisible) {
        closePdfSelector();
      } else {
        closeModal();
      }
    }
  }

  async function init() {
    // *** PRIMERO CARGAR EL MANIFEST ***
    await loadManifest();

    // *** LUEGO CONFIGURAR EL BOTÓN ***
    bindRandomButton();
    bindPdfLinks();

    // PDF.js se carga bajo demanda al abrir un PDF (mejor LCP / PageSpeed)
    createModal();
    document.addEventListener("keydown", handleKeydown);
  }

  // *** INICIALIZAR INMEDIATAMENTE ***
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  window.PdfModal = {
    open: openPdf,
    openRandom: openRandomPdf,
    close: closeModal,
    cancelCurrentLoad: cancelCurrentLoad,
    openSelector: openPdfSelector,
    closeSelector: closePdfSelector,
    getFiles: function () {
      return pdfFiles.slice();
    },
    isOpen: function () {
      return isOpen;
    },
  };
})();
