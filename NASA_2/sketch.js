const BASE_API = "https://science.nasa.gov/wp-json/wp/v2";
const APOD_BASIC_URL = `${BASE_API}/apod-basic`;

const state = {
  mode: "list" // "list" | "single"
};

const modeTabs = document.getElementById("modeTabs");
const panelList = document.getElementById("panelList");
const panelSingle = document.getElementById("panelSingle");

const pageInput = document.getElementById("pageInput");
const perPageInput = document.getElementById("perPageInput");
const dateFromPicker = document.getElementById("dateFromPicker");
const dateToPicker = document.getElementById("dateToPicker");
const dateFromReadable = document.getElementById("dateFromReadable");
const dateToReadable = document.getElementById("dateToReadable");
const legacyDateInput = document.getElementById("legacyDateInput");

const fetchBtn = document.getElementById("fetchBtn");
const latestBtn = document.getElementById("latestBtn");
const requestUrlDisplay = document.getElementById("requestUrlDisplay");
const copyEndpointBtn = document.getElementById("copyEndpointBtn");
const copyFeedback = document.getElementById("copyFeedback");
const statusBanner = document.getElementById("statusBanner");

// Vista individual
const singleView = document.getElementById("singleView");
const apodImage = document.getElementById("apodImage");
const nonImageFallback = document.getElementById("nonImageFallback");
const fallbackText = document.getElementById("fallbackText");
const apodDate = document.getElementById("apodDate");
const apodMediaType = document.getElementById("apodMediaType");
const apodPostId = document.getElementById("apodPostId");
const apodTitle = document.getElementById("apodTitle");
const apodExplanation = document.getElementById("apodExplanation");

// Vista de listado / galería
const galleryView = document.getElementById("galleryView");
const translationCache = new Map();
const translationQueue = [];
const MAX_CONCURRENT_TRANSLATIONS = 4;
let activeTranslations = 0;

function fetchTranslation(url) {
  return new Promise((resolve, reject) => {
    translationQueue.push({ url, resolve, reject });
    processTranslationQueue();
  });
}

function processTranslationQueue() {
  if (activeTranslations >= MAX_CONCURRENT_TRANSLATIONS || translationQueue.length === 0) return;

  const { url, resolve, reject } = translationQueue.shift();
  activeTranslations += 1;
  fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(resolve, reject)
    .finally(() => {
      activeTranslations -= 1;
      processTranslationQueue();
    });
}

function stripHtml(html) {
  if (!html) return "";
  const template = document.createElement("template");
  template.innerHTML = html;
  return (template.content.textContent || "")
    .replace(/\s+/g, " ")
    .replace(/^Explanation:\s*/i, "")
    .trim();
}

async function translateToSpanish(text) {
  const sourceText = stripHtml(text).trim();
  if (!sourceText) return "";
  if (/^[^A-Za-z]*$/.test(sourceText)) return sourceText;
  if (translationCache.has(sourceText)) return translationCache.get(sourceText);

  const cacheKey = `apod-es:${sourceText}`;
  try {
    const savedTranslation = localStorage.getItem(cacheKey);
    if (savedTranslation) {
      translationCache.set(sourceText, savedTranslation);
      return savedTranslation;
    }
  } catch (_) {}

  try {
    const params = new URLSearchParams({
      client: "gtx",
      sl: "en",
      tl: "es",
      dt: "t",
      q: sourceText
    });
    const data = await fetchTranslation(`https://translate.googleapis.com/translate_a/single?${params.toString()}`);
    const translatedText = Array.isArray(data?.[0])
      ? data[0].map((part) => part?.[0] || "").join("")
      : "";
    const translated = translatedText.trim() || sourceText;
    translationCache.set(sourceText, translated);
    try {
      localStorage.setItem(cacheKey, translated);
    } catch (_) {}
    return translated;
  } catch (_) {
    return sourceText;
  }
}

function translateMediaType(mediaType) {
  const types = {
    image: "imagen",
    video: "video",
    audio: "audio",
    other: "otro"
  };
  return types[mediaType] || mediaType || "no indicado";
}

function isoDateToCode(isoDate) {
  return isoDate ? isoDate.slice(2).replaceAll("-", "") : "";
}

function updateDatePreview(picker, preview) {
  if (!picker.value) {
    preview.textContent = "";
    return;
  }

  const readableDate = new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  }).format(new Date(`${picker.value}T00:00:00Z`));
  preview.textContent = `${readableDate} · ${isoDateToCode(picker.value)}`;
}

dateFromPicker.addEventListener("input", () => updateDatePreview(dateFromPicker, dateFromReadable));
dateToPicker.addEventListener("input", () => updateDatePreview(dateToPicker, dateToReadable));

function buildRequestUrl() {
  if (state.mode === "single") {
    const code = legacyDateInput.value.trim();
    return code ? `${APOD_BASIC_URL}/${encodeURIComponent(code)}` : APOD_BASIC_URL;
  }

  const params = new URLSearchParams();
  const page = Math.max(1, Number(pageInput.value) || 1);
  const perPage = Math.max(1, Math.min(25, Number(perPageInput.value) || 8));
  const from = isoDateToCode(dateFromPicker.value);
  const to = isoDateToCode(dateToPicker.value);
  pageInput.value = page;
  perPageInput.value = perPage;
  params.set("page", String(page));
  params.set("per_page", String(perPage));
  if (from) params.set("date_from", from);
  if (to) params.set("date_to", to);

  return `${APOD_BASIC_URL}?${params.toString()}`;
}

function setMode(mode) {
  state.mode = mode;
  modeTabs.querySelectorAll(".tab").forEach((tab) => {
    const isActive = tab.dataset.mode === mode;
    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-pressed", String(isActive));
  });

  const isListMode = mode === "list";
  panelList.classList.toggle("hidden", !isListMode);
  panelList.setAttribute("aria-hidden", String(!isListMode));
  panelSingle.classList.toggle("hidden", isListMode);
  panelSingle.setAttribute("aria-hidden", String(isListMode));
  requestUrlDisplay.textContent = buildRequestUrl();
  copyFeedback.textContent = "";
}

function setStatus(message, isError = false) {
  if (!message) {
    statusBanner.classList.add("hidden");
    statusBanner.textContent = "";
    return;
  }
  statusBanner.textContent = message;
  statusBanner.classList.toggle("error", isError);
  statusBanner.classList.remove("hidden");
}

function resolveImageUrl(item) {
  if (item.hdurl) return item.hdurl;
  if (item.media_type === "image" && item.url && item.url !== item.permalink) {
    return item.url;
  }
  return "";
}

async function renderSingleItem(item) {
  galleryView.classList.add("hidden");
  singleView.classList.remove("hidden");

  apodDate.textContent = item.date || "Fecha no indicada";
  apodMediaType.textContent = `Tipo de medio: ${translateMediaType(item.media_type)}`;
  apodPostId.textContent = item.post_id ? `Identificador: ${item.post_id}` : "";
  apodTitle.textContent = item.title || "Sin título";
  apodExplanation.textContent = stripHtml(item.explanation) || "Sin explicación disponible.";

  const imgUrl = resolveImageUrl(item);

  apodImage.onerror = () => {
    apodImage.classList.add("hidden");
    nonImageFallback.classList.remove("hidden");
    fallbackText.textContent = `No se puede mostrar una imagen directa (tipo de medio: ${translateMediaType(item.media_type)}).`;
  };

  if (imgUrl) {
    nonImageFallback.classList.add("hidden");
    apodImage.classList.remove("hidden");
    apodImage.alt = item.title || "Fotografía astronómica del día";
    apodImage.src = imgUrl;
  } else {
    apodImage.classList.add("hidden");
    nonImageFallback.classList.remove("hidden");
    fallbackText.textContent = `Elemento de tipo "${item.media_type || "programado"}" sin imagen directa asociada.`;
  }

  const [translatedTitle, translatedExplanation, translatedAlt] = await Promise.all([
    translateToSpanish(item.title),
    translateToSpanish(item.explanation),
    translateToSpanish(item.alt)
  ]);

  apodTitle.textContent = translatedTitle || "Sin título";
  apodExplanation.textContent = translatedExplanation || "Sin explicación disponible.";
  if (imgUrl) apodImage.alt = translatedAlt || translatedTitle || "Fotografía astronómica del día";
}

async function renderGallery(items) {
  singleView.classList.add("hidden");
  galleryView.classList.remove("hidden");
  galleryView.innerHTML = "";

  await Promise.all(items.map(async (item) => {
    const card = document.createElement("article");
    card.className = "gallery-item";

    const imgUrl = resolveImageUrl(item);
    let img = null;
    if (imgUrl) {
      img = document.createElement("img");
      img.className = "gallery-thumb";
      img.src = imgUrl;
      img.alt = item.title || "Fotografía astronómica del día";
      img.loading = "lazy";
      img.onerror = () => img.remove();
      card.appendChild(img);
    }

    const body = document.createElement("div");
    body.className = "gallery-body";

    const dateEl = document.createElement("span");
    dateEl.className = "gallery-date";
    dateEl.textContent = [item.date, translateMediaType(item.media_type)].filter(Boolean).join(" · ");

    const titleEl = document.createElement("h3");
    titleEl.className = "gallery-title bruno-ace-sc-regular";
    titleEl.textContent = item.title || "Sin título";

    const descEl = document.createElement("p");
    descEl.className = "gallery-excerpt";
    descEl.textContent = stripHtml(item.explanation) || "";

    body.append(dateEl, titleEl, descEl);
    card.appendChild(body);

    card.addEventListener("click", () => {
      renderSingleItem(item);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    galleryView.appendChild(card);

    const [translatedTitle, translatedExplanation, translatedAlt] = await Promise.all([
      translateToSpanish(item.title),
      translateToSpanish(item.explanation),
      translateToSpanish(item.alt)
    ]);

    titleEl.textContent = translatedTitle || "Sin título";
    descEl.textContent = translatedExplanation || "";
    if (imgUrl) img.alt = translatedAlt || translatedTitle || "Fotografía astronómica del día";
  }));
}

function normalizeCollection(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.posts)) return data.posts;
    return [data];
  }
  return [];
}

async function runQuery() {
  const url = buildRequestUrl();
  requestUrlDisplay.textContent = url;
  copyFeedback.textContent = "";
  setStatus("Consultando servicio APOD...");

  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al solicitar ${url}`);
    }

    const data = await res.json();
    setStatus("");
    if (state.mode === "single" && !Array.isArray(data)) {
      renderSingleItem(data);
      return;
    }

    const items = normalizeCollection(data);
    if (items.length === 0) {
      setStatus("No se encontraron elementos para esta consulta.", true);
      return;
    }

    if (items.length === 1 && state.mode === "single") {
      renderSingleItem(items[0]);
    } else {
      renderGallery(items);
    }
  } catch (err) {
    setStatus(`Error en la consulta: ${err.message}`, true);
  }
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();

  try {
    if (!document.execCommand("copy")) {
      throw new Error("El navegador no permitió copiar al portapapeles.");
    }
  } finally {
    textarea.remove();
  }
}

modeTabs.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab");
  if (!tab) return;

  setMode(tab.dataset.mode);
});

latestBtn.addEventListener("click", () => {
  pageInput.value = "1";
  perPageInput.value = "8";
  dateFromPicker.value = "";
  dateToPicker.value = "";
  updateDatePreview(dateFromPicker, dateFromReadable);
  updateDatePreview(dateToPicker, dateToReadable);
  setMode("list");
  runQuery();
});

fetchBtn.addEventListener("click", runQuery);
copyEndpointBtn.addEventListener("click", async () => {
  const endpoint = requestUrlDisplay.textContent.trim();
  if (!endpoint) {
    copyFeedback.textContent = "No hay un endpoint para copiar.";
    return;
  }

  try {
    await copyTextToClipboard(endpoint);
    copyFeedback.textContent = "Copiado al portapapeles.";
  } catch (err) {
    copyFeedback.textContent = "No se pudo copiar el endpoint.";
    setStatus(`No se pudo copiar el endpoint: ${err.message}`, true);
  }
});

requestUrlDisplay.textContent = buildRequestUrl();
runQuery();