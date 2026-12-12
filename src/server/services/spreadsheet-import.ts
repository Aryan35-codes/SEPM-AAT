import "server-only";
import ExcelJS from "exceljs";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 500;

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  name: string;
  email: string;
  rollNumber: string;
}

export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") {
      return value.text;
    }
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("");
    }
    if ("result" in value && value.result !== undefined) {
      return cellToString(value.result as ExcelJS.CellValue);
    }
  }
  return "";
}

async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error("The workbook does not contain any sheets.");
  }

  const rows: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (excelRow) => {
    const values = Array.isArray(excelRow.values) ? excelRow.values : [];
    // ExcelJS row.values is 1-indexed (index 0 is empty)
    const cells = values.slice(1).map((val) => cellToString(val ?? null));
    if (cells.some((c) => c.trim() !== "")) {
      rows.push(cells);
    }
  });
  return rows;
}

export async function parseStudentSpreadsheet(params: {
  fileName: string;
  sizeBytes: number;
  buffer: ArrayBuffer;
}): Promise<ParsedSpreadsheetRow[]> {
  if (params.sizeBytes > MAX_IMPORT_BYTES) {
    throw new Error("This file exceeds the 2 MB limit for student imports.");
  }

  const lowerName = params.fileName.toLowerCase();
  let grid: string[][];

  if (lowerName.endsWith(".csv")) {
    const text = new TextDecoder("utf-8").decode(params.buffer);
    grid = parseCsvText(text);
  } else if (lowerName.endsWith(".xlsx")) {
    grid = await parseXlsxBuffer(params.buffer);
  } else {
    throw new Error("Upload a .csv or .xlsx spreadsheet.");
  }

  if (grid.length === 0) {
    throw new Error("The spreadsheet is empty.");
  }

  const headers = grid[0].map((h) => h.trim().toLowerCase());
  const nameIdx = headers.indexOf("name");
  const emailIdx = headers.indexOf("email");
  const rollIdx = headers.indexOf("roll_number");

  const missing: string[] = [];
  if (nameIdx === -1) missing.push("name");
  if (emailIdx === -1) missing.push("email");
  if (rollIdx === -1) missing.push("roll_number");

  if (missing.length > 0) {
    throw new Error(
      `Missing required column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`
    );
  }

  const dataRows = grid.slice(1);
  if (dataRows.length === 0) {
    throw new Error("The spreadsheet has headers but no student rows.");
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new Error(
      `This file has ${dataRows.length} rows. The limit is ${MAX_IMPORT_ROWS} rows per import.`
    );
  }

  return dataRows.map((cols, idx) => ({
    rowNumber: idx + 2,
    name: (cols[nameIdx] ?? "").trim(),
    email: (cols[emailIdx] ?? "").trim().toLowerCase(),
    rollNumber: (cols[rollIdx] ?? "").trim().toUpperCase(),
  }));
}

