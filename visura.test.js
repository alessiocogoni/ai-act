import test from "node:test";
import assert from "node:assert/strict";
import { extractVisuraData } from "./visura.js";

test("extracts common Italian company registry fields from selectable PDF text", () => {
  const text = [
    "DATI IDENTIFICATIVI",
    "Denominazione: ALFA SERVIZI SRL",
    "Codice fiscale: 01234567890",
    "Partita IVA: 01234567890",
    "Forma giuridica: SOCIETA' A RESPONSABILITA' LIMITATA",
    "Numero REA: CA - 123456",
    "Indirizzo sede legale: VIA ROMA 10, 09100 CAGLIARI (CA)",
    "PEC: alfa@examplepec.it",
    "Codice ATECO 2007: 62.01.00",
    "Data iscrizione: 12/03/2018",
  ].join("\n");
  const result = extractVisuraData(text);
  assert.equal(result.name, "ALFA SERVIZI SRL");
  assert.equal(result.displayName, "ALFA SERVIZI SRL");
  assert.equal(result.vat, "01234567890");
  assert.equal(result.fiscalCode, "01234567890");
  assert.equal(result.legalForm, "SOCIETA' A RESPONSABILITA' LIMITATA");
  assert.equal(result.rea, "CA-123456");
  assert.equal(result.address, "VIA ROMA 10, 09100 CAGLIARI (CA)");
  assert.equal(result.postalCode, "09100");
  assert.equal(result.province, "CA");
  assert.equal(result.pec, "alfa@examplepec.it");
  assert.equal(result.ateco, "62.01.00");
  assert.equal(result.registrationDate, "2018-03-12");
});

test("does not invent values when a field is absent", () => {
  const result = extractVisuraData("Denominazione: BETA SRL\nPartita IVA: 12345678901");
  assert.deepEqual(result, { name: "BETA SRL", displayName: "BETA SRL", vat: "12345678901" });
});

test("returns no fields for unrelated or unreadable text", () => {
  assert.deepEqual(extractVisuraData("Documento non leggibile"), {});
});


test("extracts fields from the two-column layout used by the uploaded Chamber of Commerce visura", () => {
  const text = [
    "AIO ACT S.R.L.                                                        DATI ANAGRAFICI",
    "Indirizzo Sede legale              SIAMAGGIORE (OR) VIA",
    "DELLE MIMOSE 3 CAP 09070",
    "Domicilio digitale/PEC             aioact@pec.it",
    "Numero REA                         OR - 372840",
    "Codice fiscale e n.iscr. al        01294720956",
    "Registro Imprese",
    "Partita IVA                        01294720956",
    "Forma giuridica                    societa' a responsabilita' limitata",
    "Data atto di costituzione          21/03/2026",
    "Data iscrizione                    21/04/2026",
    "informazioni costitutive           Denominazione: AIO ACT S.R.L.",
    "Classificazione ATECO 2025         Codice: 62.10.00 - attività di programmazione informatica"
  ].join("\\n");
  const result = extractVisuraData(text);
  assert.equal(result.name, "AIO ACT S.R.L.");
  assert.equal(result.displayName, "AIO ACT S.R.L.");
  assert.equal(result.vat, "01294720956");
  assert.equal(result.fiscalCode, "01294720956");
  assert.equal(result.pec, "aioact@pec.it");
  assert.equal(result.legalForm, "societa' a responsabilita' limitata");
  assert.equal(result.rea, "OR-372840");
  assert.equal(result.ateco, "62.10.00");
  assert.equal(result.registrationDate, "2026-04-21");
  assert.equal(result.incorporationDate, "2026-03-21");
  assert.equal(result.city, "SIAMAGGIORE");
  assert.equal(result.province, "OR");
  assert.equal(result.address, "VIA DELLE MIMOSE 3");
  assert.equal(result.postalCode, "09070");
});
