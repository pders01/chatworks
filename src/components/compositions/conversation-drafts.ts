import type { ComposerDraft } from "../chat/composer.js";
import { MAX_ATTACHMENTS_TOTAL_BYTES } from "../../lib/attachments.js";

type Session = string | null;
type SavedDraft = { draft: ComposerDraft; filesExpired: boolean };

// Only inactive drafts live here. Null is the unallocated conversation,
// not a fallback for an unknown session. One store per repository and host.
export class ConversationDrafts {
  private readonly saved = new Map<Session, SavedDraft>();

  take(id: Session) {
    const saved = this.saved.get(id);
    this.saved.delete(id);
    return saved;
  }

  save(id: Session, draft: ComposerDraft) {
    if (!draft.text && !draft.attachments.length) return;
    this.saved.set(id, { draft, filesExpired: false });
    if (!draft.attachments.length) return;
    // Keep at most one message's worth of upload bytes across inactive
    // sessions. Drop whole sets rather than silently restoring partial ones.
    let remaining = MAX_ATTACHMENTS_TOTAL_BYTES;
    for (const entry of [...this.saved.values()].reverse()) {
      const bytes = entry.draft.attachments.reduce((sum, file) => sum + file.size, 0);
      if (bytes <= remaining) remaining -= bytes;
      else {
        entry.filesExpired = true;
        entry.draft = { text: entry.draft.text, attachments: [] };
      }
    }
  }
}
