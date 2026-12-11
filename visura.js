const PDFJS_VERSION = "4.10.38";
const TESSERACT_VERSION = "5.1.1";
const MAX_PAGES = 30;
const MAX_OCR_PAGES = 10;

const clean = value => String(value ?? "")
  .replace(/[\u00a0\u2007\u202f]/g, " ")
  .replace(/[\t ]+/g, " ")
  .replace(/\s+([,.;:])/g, "$1")
  .trim();

const nonValue = /^(?:[-–—:;,.]*|non disponibile|non dichiarato|nessuno|n\.?d\.?|non presente)$/i;
const labelAliases = {
  name: ["Denominazione", "Ragione sociale", "Nome impresa", "Denominazione impresa"],
  vat: ["Partita IVA", "Partita I.V.A.", "P. IVA", "P. I.V.A.", "Numero IVA"],
  fiscalCode: ["Codice fiscale", "Cod. fiscale", "C.F."],
  pec: ["Indirizzo PEC", "PEC", "Posta elettronica certificata"],
  email: ["Indirizzo e-mail", "Indirizzo email", "E-mail", "Email"],
  legalForm: ["Forma giuridica", "Natura giuridica", "Tipo impresa"],
  rea: ["Numero REA", "REA"],
  ateco: ["Codice ATECO", "Classificazione ATECO 2025", "Attività prevalente - Codice ATECO", "Attivita prevalente - Codice ATECO"],
  registrationDate: ["Data iscrizione", "Data di iscrizione", "Iscritta al Registro Imprese", "Data costituzione", "Data di costituzione", "Costituita il"],
  address: ["Indirizzo sede legale", "Sede legale", "Indirizzo"],
  postalCode: ["CAP"],
  city: ["Comune sede legale", "Comune", "Località", "Localita", "Città", "Citta"],
  province: ["Provincia"],
  country: ["Stato", "Paese"]
};
const allLabels = Object.values(labelAliases).flat().sort((a,b) => b.length-a.length);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lineValue(text, labels, max = 180) {
  const lines = String(text || "").split(/\n+/).map(clean).filter(Boolean);
  const alternatives = labels.map(escapeRegExp).join("|");
  const labelRe = new RegExp("^(?:" + alternatives + ")\\b", "i");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!labelRe.test(line)) continue;
    let value = clean(line.replace(labelRe, "").replace(/^\s*[:：–—-]\s*/, ""));
    if (value && !nonValue.test(value)) {
      // A PDF row can contain two adjacent columns. Do not absorb the next field.
      const nextLabel = allLabels.map(escapeRegExp).join("|");
      value = clean(value.split(new RegExp("\\s+(?:" + nextLabel + ")\\b", "i"))[0]);
      if (value.length > max) value = value.slice(0, max).trim();
      if (value && !nonValue.test(value)) return value;
    }
    const next = lines[i + 1] || "";
    if (next && !new RegExp("^(?:" + allLabels.map(escapeRegExp).join("|") + ")\\b", "i").test(next) && !nonValue.test(next)) {
      return next.slice(0, max);
    }
  }
  // Some PDF generators flatten the page into a single text line.
  const flat = clean(text).replace(/\s+/g, " ");
  const re = new RegExp("(?:^|\\s)(?:" + alternatives + ")\\s*[:：–—-]?\\s+([^]{2," + max + "}?)(?=\\s+(?:" + allLabels.map(escapeRegExp).join("|") + ")\\b|$)", "i");
  const match = flat.match(re);
  const value = clean(match?.[1] || "");
  return value && !nonValue.test(value) ? value : "";
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = String(text || "").match(pattern);
    if (match?.[1]) {
      const value = clean(match[1]);
      if (value && !nonValue.test(value)) return value;
    }
  }
  return "";
}

function normalizeDate(value) {
  const m = clean(value).match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return "";
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return "";
  return year + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
}

function extractVisuraData(rawText) {
  const text = String(rawText || "").replace(/\r/g, "\n").replace(/[\u00a0\u2007\u202f]/g, " ");
  const compact = text.replace(/[ \t]+/g, " ");
  const values = {};
  values.name = lineValue(text, labelAliases.name, 180) ||
    firstMatch(text, [/(?:^|\n)\s*Denominazione\s*[:：]?\s*([^\n]{2,180})/i]);
  // Keep the registered name isolated when PDF extraction joins adjacent rows.
  values.name = clean(values.name.split(/\\n|\r?\n/)[0].replace(/\s+Classificazione\s+ATECO.*$/i, ""));
  // The UI exposes the registered company name in two separate fields.
  values.displayName = values.name;
  // Chamber of Commerce PDFs often use two-column tables without colons.
  const flatRegistryText = text.replace(/\s+/g, " ");
  const registryAddress = flatRegistryText.match(/Indirizzo\s+Sede\s+legale\s+([A-ZÀ-Ü][A-ZÀ-Ü' ]{2,50}?)\s+\(([A-Z]{2})\)\s+VIA\s+(.+?)\s+CAP\s+(\d{5})/i);
  if (registryAddress) {
    values.city = clean(registryAddress[1]);
    values.province = registryAddress[2].toUpperCase();
    values.address = clean("VIA " + registryAddress[3]).replace(/\s+/g, " ").trim();
    values.postalCode = registryAddress[4];
  }
  values.incorporationDate = normalizeDate(firstMatch(text, [
    /Data\s+atto\s+di\s+costituzione\s*[:：]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/i,
    /Data\s+di\s+costituzione\s*[:：]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/i
  ]));
  values.vat = firstMatch(compact, [
    /(?:Partita\s+IVA|Partita\s+I\.?V\.?A\.?|P\.?\s*I\.?V\.?A\.?|Numero\s+IVA)\s*[:：]?\s*([0-9][0-9 .-]{8,16})/i
  ]).replace(/\D/g, "");
  values.fiscalCode = firstMatch(compact, [
    /(?:Codice\s+fiscale(?:\s+e\s+n\.?\s*iscr\.?\s*al)?|Cod\.\s*fiscale|C\.?\s*F\.?)\s*[:：]?\s*([A-Z0-9]{11,16})/i
  ]).replace(/\s/g, "").toUpperCase();
  values.pec = firstMatch(text, [
    /(?:Indirizzo\s+PEC|PEC|Posta\s+elettronica\s+certificata)\s*[:：]?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i
  ]);
  values.email = firstMatch(text, [
    /(?:Indirizzo\s+e-?mail|Email|E-mail)\s*[:：]?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i
  ]);
  values.legalForm = lineValue(text, labelAliases.legalForm, 120);
  values.rea = firstMatch(compact, [
    /(?:Numero\s+REA|REA)\s*[:：]?\s*([A-Z]{2}\s*[-:]?\s*[0-9]{3,})/i
  ]).replace(/\s/g, "").toUpperCase();
  values.ateco = firstMatch(compact, [
    /(?:Codice\s+ATECO(?:\s*20\d{2})?|Attivit[àa]\s+prevalente\s*[-:]?\s*Codice(?:\s+ATECO)?)\s*[:：]?\s*([0-9]{2}(?:\.[0-9]{1,4}){1,3})/i,
    /Classificazione\s+ATECO\s+20\d{2}\s+Codice\s*[:：]?\s*([0-9]{2}(?:\.[0-9]{1,4}){1,3})/i
  ]);
  const rawDate = lineValue(text, labelAliases.registrationDate, 40) ||
    firstMatch(text, [/(?:Data\s+iscrizione|Data\s+di\s+iscrizione|Iscritta\s+al\s+Registro\s+Imprese|Data\s+costituzione|Data\s+di\s+costituzione|Costituita\s+il)\s*[:：]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/i]);
  values.registrationDate = normalizeDate(rawDate);
  values.address = values.address || lineValue(text, labelAliases.address, 220) ||
    firstMatch(text, [/((?:VIA|VIALE|PIAZZA|CORSO|STRADA|LARGO|VICOLO|LOCALIT[ÀA])\s+[^\n]{5,130})/i]);
  const addressTail = values.address || "";
  values.postalCode = firstMatch(addressTail, [/\b([0-9]{5})\b/]) ||
    lineValue(text, labelAliases.postalCode, 10) ||
    firstMatch(text, [/(?:CAP)\s*[:：]?\s*([0-9]{5})/i]);
  values.province = firstMatch(addressTail, [/[,(]\s*([A-Z]{2})\s*\)?\s*$/i]) ||
    lineValue(text, labelAliases.province, 40) ||
    firstMatch(text, [/(?:Provincia)\s*[:：]?\s*([A-Z]{2})\b/i]) ||
    values.province || "";
  values.city = lineValue(text, labelAliases.city, 70) || values.city || "";
  values.country = firstMatch(text, [/(?:Stato|Paese)\s*[:：]?\s*(Italia|Repubblica\s+Italiana)/i]);
  return Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === "string" && value.trim()));
}

function pageTextInReadingOrder(items) {
  // PDF.js often returns one text item per word; preserve visual rows using Y coordinates.
  const rows = new Map();
  for (const item of items || []) {
    const value = clean(item.str);
    if (!value) continue;
    const y = Number(item.transform?.[5]);
    const x = Number(item.transform?.[4]);
    const key = Number.isFinite(y) ? Math.round(y * 2) / 2 : 0;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ x: Number.isFinite(x) ? x : 0, value });
  }
  return [...rows.entries()]
    .sort((a,b) => b[0] - a[0])
    .map(([, row]) => row.sort((a,b) => a.x - b.x).map(item => item.value).join(" "))
    .join("\n");
}

async function loadPdfJs() {
  return import("https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/legacy/build/pdf.mjs");
}

async function loadTesseract() {
  const mod = await import("https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/+esm");
  return mod.default || mod;
}

export async function readVisuraPdf(file, onProgress = () => {}) {
  if (!(file instanceof Blob) || file.size === 0 || file.size > 2 * 1024 * 1024) {
    throw new Error("La visura deve essere un PDF non vuoto di massimo 2 MB.");
  }
  const header = new TextDecoder().decode(await file.slice(0, 5).arrayBuffer());
  if (header !== "%PDF-") throw new Error("Il file selezionato non è un PDF valido.");
  onProgress("Caricamento del lettore PDF…");
  let pdf;
  try {
    const pdfjs = await loadPdfJs();
    pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/legacy/build/pdf.worker.mjs";
    pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  } catch (error) {
    throw new Error("Non riesco ad aprire il PDF nel browser. Ricarica la pagina e riprova; se il problema continua, il lettore PDF non è raggiungibile. " + (error?.message || ""));
  }
  if (!pdf.numPages || pdf.numPages > MAX_PAGES) {
    await pdf.destroy();
    throw new Error("La visura deve contenere al massimo " + MAX_PAGES + " pagine.");
  }
  const pageCount = pdf.numPages;
  let text = "";
  let usedOCR = false;
  let warning = "";
  const ocrPages = Math.min(pdf.numPages, MAX_OCR_PAGES);
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      onProgress("Lettura del testo della pagina " + pageNumber + " di " + pdf.numPages + "…");
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      text += pageTextInReadingOrder(content.items) + "\n";
    }
    let extracted = extractVisuraData(text);
    if (Object.keys(extracted).length < 4 && ocrPages > 0) {
      onProgress("Testo incompleto: avvio OCR italiano nel browser…");
      let worker;
      try {
        const Tesseract = await loadTesseract();
        worker = await Tesseract.createWorker("ita", 1, {
          logger: message => {
            if (message.status === "recognizing text") onProgress("OCR: pagina in elaborazione (" + Math.round((message.progress || 0) * 100) + "%)…");
          },
          workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/dist/worker.min.js",
          corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",
          langPath: "https://tessdata.projectnaptha.com/4.0.0"
        });
        let ocrText = "";
        for (let pageNumber = 1; pageNumber <= ocrPages; pageNumber++) {
          onProgress("OCR della pagina " + pageNumber + " di " + ocrPages + "…");
          const page = await pdf.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1.8 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const context = canvas.getContext("2d", { alpha: false });
          if (!context) throw new Error("Canvas non disponibile nel browser.");
          await page.render({ canvasContext: context, viewport }).promise;
          const result = await worker.recognize(canvas);
          ocrText += result.data.text + "\n";
          canvas.width = canvas.height = 0;
        }
        const ocrValues = extractVisuraData(ocrText);
        extracted = { ...extracted, ...ocrValues };
        usedOCR = true;
      } catch (error) {
        if (!Object.keys(extracted).length) throw new Error("OCR non disponibile o non riuscito. Controlla la connessione e riprova. " + (error?.message || ""));
        warning = "OCR non disponibile: sono stati mantenuti i dati leggibili nel testo del PDF.";
      } finally {
        await worker?.terminate();
      }
    }
    if (!Object.keys(extracted).length) {
      throw new Error("Il PDF si apre, ma non sono stati riconosciuti dati aziendali. Potrebbe avere un layout diverso o essere una scansione poco leggibile.");
    }
    onProgress("Estrazione completata: " + Object.keys(extracted).length + " campi individuati.");
    return {
      values: extracted,
      pages: pageCount,
      method: usedOCR ? "ocr" : "pdf-text",
      warning,
      extractedAt: new Date().toISOString()
    };
  } finally {
    await pdf.destroy();
  }
}

export { extractVisuraData };
