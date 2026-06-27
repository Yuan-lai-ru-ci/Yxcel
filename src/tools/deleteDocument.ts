import fs from "fs";
import { getDB } from "../db.js";

export interface DeleteDocumentResult {
  success: boolean;
}

export function deleteDocumentHandler(documentId: string): DeleteDocumentResult {
  const db = getDB();

  // Check document exists
  const doc = db.prepare("SELECT * FROM excel_documents WHERE id = ?").get(documentId) as
    | Record<string, unknown>
    | undefined;

  if (!doc) {
    throw new Error(`Document not found: ${documentId}`);
  }

  // Delete the physical file (best-effort)
  const filePath = doc.file_path as string;
  if (filePath) {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore file deletion errors — the file may have been moved or already deleted
    }
  }

  // Delete from database (excel_rows cascades via foreign key)
  db.prepare("DELETE FROM excel_documents WHERE id = ?").run(documentId);

  return { success: true };
}
