const PDFJS_VERSION = "4.10.38";
const TESSERACT_VERSION = "5.1.1";
const MAX_PAGES = 30;
const MAX_OCR_PAGES = 10;

const clean = (value) => String(value || "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      const value = clean(match[1]).replace(/\s{2,}/g, " ");
      if (value && !/^(?:non disponibile|non dichiarato|nessuno)$/i.test(value)) return value;
    }
  }
  return "";
}

function labelValue(text, labels, max = 180) {
  const label = labels.join("|");
  const escaped = label;
  const patterns = [
    new RegExp("(?:^|\\n)\\s*(?:" + escaped + ")\\s*[:：-]?\\s*([^\\n]{2," + max + "})", "im"),
    new RegExp("(?:" + escaped + ")\\s*[:：]\\s*([^\\n]{2," + max + "})", "i"),
  ];
  return firstMatch(text, patterns);
}

function extractVisuraData(rawText) {
  const text = String(rawText || "").replace(/\r/g, "\n").replace(/[\u00a0\u2007]/g, " ");
  const compact = text.replace(/[ \t]+/g, " ");
  const values = {};
  values.name = labelValue(text, ["Denominazione", "Ragione sociale", "Nome impresa", "Denominazione impresa"], 180);
  values.vat = firstMatch(compact, [
    /(?:Partita\s+IVA|P\.\s*IVA|Partita\s+I\.V\.A\.)\s*[:：]?\s*([0-9]{11})/i,
    /(?:IVA)\s*[:：]\s*([0-9]{11})/i,
  ]);
  values.fiscalCode = firstMatch(compact, [
    /(?:Codice\s+fiscale|C\.F\.)\s*[:：]?\s*([A-Z0-9]{11,16})/i,
  ]);
  values.pec = firstMatch(text, [
    /(?:Indirizzo\s+PEC|PEC|Posta\s+elettronica\s+certificata)\s*[:：]?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i,
  ]);
  values.email = firstMatch(text, [
    /(?:Indirizzo\s+e-?mail|Email|E-mail)\s*[:：]?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i,
  ]);
  values.legalForm = labelValue(text, ["Forma giuridica", "Natura giuridica", "Tipo impresa"], 120);
  values.rea = firstMatch(compact, [
    /(?:Numero\s+REA|REA)\s*[:：]?\s*([A-Z]{2}\s*[-:]?\s*[0-9]{3,})/i,
  ]);
  values.ateco = firstMatch(text, [
    /(?:Codice\s+ATECO(?:\s*\d{4})?|Attivit[àa]\s+prevalente\s*[-:]?\s*Codice)\s*[:：]?\s*([0-9]{2}(?:\.[0-9]{2}){1,3})/i,
  ]);
  values.registrationDate = firstMatch(text, [
    /(?:Data\s+iscrizione|Iscritta\s+al\s+Registro\s+Imprese|Data\s+di\s+iscrizione)\s*[:：]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/i,
    /(?:Data\s+costituzione|Costituita\s+il)\s*[:：]?\s*(\d{1,2}[./-]\d{1,2}[./-]\d{4})/i,
  ]);
  let address = labelValue(text, ["Indirizzo sede legale", "Sede legale", "Indirizzo"], 220);
  if (!address) {
    address = firstMatch(text, [/((?:VIA|VIALE|PIAZZA|CORSO|STRADA|LARGO|VICOLO)\s+[^\n]{5,130})/i]);
  }
  values.address = address;
  const addressTail = address || "";
  values.postalCode = firstMatch(addressTail, [/\b([0-9]{5})\b/]) || firstMatch(text, [/(?:CAP)\s*[:：]?\s*([0-9]{5})/i]);
  values.province = firstMatch(addressTail, [/[,(]\s*([A-Z]{2})\s*\)?\s*$/i]) || firstMatch(text, [/(?:Provincia)\s*[:：]?\s*([A-Z]{2})\b/i]);
  const city = firstMatch(text, [/(?:Comune|Localit[àa]|Citt[àa])\s*(?:sede\s+legale)?\s*[:：]?\s*([^\n,;]{2,70})/i]);
  values.city = city;
  values.country = firstMatch(text, [/(?:Stato|Paese)\s*[:：]?\s*(Italia|Repubblica\s+Italiana)/i]);
  values.sector = "";
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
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
  onProgress("Lettura del PDF…");
  const pdfjs = await loadPdfJs();
  pdfjs.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@" + PDFJS_VERSION + "/legacy/build/pdf.worker.mjs";
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  if (!pdf.numPages || pdf.numPages > MAX_PAGES) {
    await pdf.destroy();
    throw new Error("La visura deve contenere al massimo " + MAX_PAGES + " pagine.");
  }
  const pageCount = pdf.numPages;
  let text = "";
  let usedOCR = false;
  let warning = "";
  const pages = Math.min(pdf.numPages, MAX_OCR_PAGES);
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str + (item.hasEOL ? "\n" : " ")).join("") + "\n";
  }
  let extracted = extractVisuraData(text);
  if (Object.keys(extracted).length < 4 && pages > 0) {
    onProgress("PDF senza testo selezionabile o incompleto: avvio OCR in italiano nel browser…");
    let worker;
    try {
      const Tesseract = await loadTesseract();
      worker = await Tesseract.createWorker("ita", 1, {
        logger: message => {
          if (message.status === "recognizing text") onProgress("Riconoscimento testo: " + Math.round((message.progress || 0) * 100) + "%");
        },
        workerPath: "https://cdn.jsdelivr.net/npm/tesseract.js@" + TESSERACT_VERSION + "/dist/worker.min.js",
        corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1",
        langPath: "https://tessdata.projectnaptha.com/4.0.0",
      });
      let ocrText = "";
      for (let pageNumber = 1; pageNumber <= pages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1.6 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d", { alpha: false });
        await page.render({ canvasContext: context, viewport }).promise;
        const result = await worker.recognize(canvas);
        ocrText += result.data.text + "\\n";
        canvas.width = canvas.height = 0;
      }
      const ocrValues = extractVisuraData(ocrText);
      extracted = { ...extracted, ...ocrValues };
      usedOCR = true;
    } catch (error) {
      if (!Object.keys(extracted).length) {
        await pdf.destroy();
        throw new Error("OCR non disponibile o non riuscito. Verifica la connessione e riprova: " + (error.message || "errore di lettura"));
      }
      warning = "OCR non disponibile: sono stati mantenuti soltanto i dati leggibili nel testo del PDF.";
    } finally {
      await worker?.terminate();
    }
  }
  await pdf.destroy();
  if (!Object.keys(extracted).length) {
    throw new Error("Non ho individuato dati anagrafici leggibili. Verifica che la visura sia nitida e aggiornata.");
  }
  return {
    values: extracted,
    pages: pageCount,
    method: usedOCR ? "ocr" : "pdf-text",
    warning,
    extractedAt: new Date().toISOString(),
  };
}

export { extractVisuraData };
