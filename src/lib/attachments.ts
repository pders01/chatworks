/**
 * Read browser files and check attachment limits before sending. The server independently validates each request.
 *
 * @module attachments
 */
import { type ClientAttachment, fmtBytes, messageOf } from "./chat-types.js";

/** Types accepted by the composer. The server applies its own limits and policy. */
export const ALLOWED_ATTACHMENT_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/plain",
]);
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_TOTAL_BYTES = 20 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 8;

/** Read the whole file into memory. Check file size, type and batch limits before calling. */
export async function readFileToAttachment(file: File): Promise<ClientAttachment> {
  const buf = await file.arrayBuffer();
  const data = new Uint8Array(buf);
  const att: ClientAttachment = {
    mimeType: file.type || "application/octet-stream",
    filename: file.name || "attachment",
    size: data.byteLength,
    data,
  };
  if (att.mimeType.startsWith("image/")) {
    att.url = bytesToDataURL(data, att.mimeType);
  }
  return att;
}

/**
 * Check and read a batch against the composer's per-file, count and total limits.
 * Only accepted files count against the remaining allowance. Reaching the count
 * limit stops the batch. File errors are returned as messages, not thrown.
 *
 * @param existing - Attachments already accepted for this draft. Not mutated.
 * @param files - Files from a picker, paste or drop event, in selection order.
 * @returns New attachments only, plus messages for rejected files.
 */
export async function readAttachmentBatch(
  existing: readonly ClientAttachment[],
  files: FileList | readonly File[],
) {
  const additions: ClientAttachment[] = [];
  const rejections: string[] = [];
  let runningTotal = existing.reduce((n, a) => n + a.size, 0);
  for (const f of Array.from(files)) {
    if (existing.length + additions.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      rejections.push(`max ${MAX_ATTACHMENTS_PER_MESSAGE} attachments reached`);
      break;
    }
    if (!ALLOWED_ATTACHMENT_MIMES.has(f.type)) {
      rejections.push(`${f.name}: unsupported type ${f.type || "unknown"}`);
      continue;
    }
    if (f.size > MAX_ATTACHMENT_BYTES) {
      rejections.push(
        `${f.name}: too large (${fmtBytes(f.size)} > ${fmtBytes(MAX_ATTACHMENT_BYTES)})`,
      );
      continue;
    }
    if (runningTotal + f.size > MAX_ATTACHMENTS_TOTAL_BYTES) {
      rejections.push(`${f.name}: would exceed total size cap`);
      continue;
    }
    try {
      const att = await readFileToAttachment(f);
      additions.push(att);
      runningTotal += att.size;
    } catch (e) {
      rejections.push(`${f.name}: ${messageOf(e)}`);
    }
  }
  return { additions, rejections };
}

// bytesToDataURL builds a data: URL from raw bytes.
function bytesToDataURL(data: Uint8Array, mime: string): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}
