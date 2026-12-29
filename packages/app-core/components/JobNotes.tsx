import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import Card from './Card';
import { SectionTitle } from './Grouped';
import LinkedText from './LinkedText';
import { Text, TextInput } from './Text';
import { Colors, MIN_TOUCH_TARGET, Radius, ROW_INSET, Spacing, Typography } from '../constants/theme';
import { useToast } from '../hooks/useToast';
import { showAlert } from '../lib/alert';
import { readNoteDraft, writeNoteDraft } from '../lib/noteDrafts';
import { deleteNoteLater, keepNote } from '../lib/noteEdits';
import { relativeDay } from '../lib/relativeDay';
import { addComment, getComments, updateComment } from '../lib/supabase';
import type { Comment } from '../types';

interface Props {
  jobId: string;
  /** Whose notes can be changed: each person says their own piece. */
  me: string;
  comments: Comment[];
  onComments: React.Dispatch<React.SetStateAction<Comment[]>>;
  /** Whether the box holds words nobody has added yet, for the page's footer. */
  onWaiting: (waiting: boolean) => void;
}

/**
 * What has been said on a job, and the box to say more. One component for an
 * issue and an upkeep job, because a note is the only way one person tells the
 * other anything and it has to work the same way in both apps.
 */
export default function JobNotes({ jobId, me, comments, onComments: setComments, onWaiting }: Props) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  /** Your own note being changed in place, and what its box holds. */
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [noteEdit, setNoteEdit] = useState('');
  /** Notes taken back and waiting out their Undo, hidden meanwhile. */
  const [hiddenNotes, setHiddenNotes] = useState<Set<string>>(() => new Set());
  const [draft, setDraft] = useState('');
  /**
   * A note half-typed here is kept on this device and put back when the job is
   * opened again (`lib/noteDrafts.ts`) — never sent: a note is a message, and
   * `add_comment` starts the job. A kept draft never lands over words typed
   * since the page opened.
   */
  const noteTouched = useRef(false);
  useEffect(() => {
    let live = true;
    readNoteDraft(jobId).then((kept) => {
      if (live && kept && !noteTouched.current) setDraft(kept);
    });
    return () => { live = false; };
  }, [jobId]);
  const changeNote = useCallback((text: string) => {
    noteTouched.current = true;
    setDraft(text);
    void writeNoteDraft(jobId, text);
  }, [jobId]);
  /** Whether the note box has the cursor. It opens to four lines while it
   *  does, or while it holds words. */
  const [noteFocused, setNoteFocused] = useState(false);
  const noteOpen = noteFocused || draft.length > 0;

  const waiting = draft.trim().length > 0;
  useEffect(() => { onWaiting(waiting); }, [waiting, onWaiting]);

  /**
   * Changing a note you wrote. Only yours offer it, and the server refuses
   * anybody else's in words. It never starts the job — correcting a note is
   * not new work — and the note says *edited* afterwards, so a change made
   * after the other person read it does not pass for what they read.
   */
  async function saveNoteEdit(comment: Comment) {
    const body = noteEdit.trim();
    if (!body) return;
    if (body === comment.body) {
      setEditingNote(null);
      return;
    }
    setBusy(true);
    try {
      const saved = await updateComment(comment.id, body);
      setComments((now) => now.map((one) => (one.id === comment.id ? { ...saved, authorName: one.authorName } : one)));
      setEditingNote(null);
    } catch (err: any) {
      showAlert("Couldn't change that note", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  /** Taking a note back: gone from the page now, deleted once Undo has had its chance. */
  function removeNote(comment: Comment) {
    setEditingNote(null);
    setHiddenNotes((now) => new Set(now).add(comment.id));
    const unhide = () => setHiddenNotes((now) => {
      const next = new Set(now);
      next.delete(comment.id);
      return next;
    });
    deleteNoteLater(comment.id).then((deleted) => {
      if (deleted) setComments((now) => now.filter((one) => one.id !== comment.id));
      else {
        unhide();
        showAlert("Couldn't delete that note", 'It is still on the job.');
      }
    });
    showToast('Note deleted', {
      label: 'Undo',
      onPress: () => {
        keepNote(comment.id);
        unhide();
      },
    });
  }

  async function handleComment() {
    if (!draft.trim()) return;
    setBusy(true);
    try {
      await addComment(jobId, draft.trim());
      setDraft('');
      void writeNoteDraft(jobId, '');
      setComments(await getComments(jobId));
    } catch (err: any) {
      showAlert("Couldn't add that", err?.message ?? 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
        <View style={styles.block}>
          <SectionTitle title={comments.length > 0 ? `Notes (${comments.length})` : 'Notes'} />
          <Card elevation="md" style={styles.card}>
            {comments.filter((one) => !hiddenNotes.has(one.id)).map((comment, index) => {
              const mine = comment.authorId === me;
              const editing = editingNote === comment.id;
              return (
                <View key={comment.id} style={[styles.comment, index === 0 && styles.commentFirst]}>
                  <View style={styles.commentHead}>
                    <Text style={styles.commentAuthor}>
                      {mine ? 'You' : comment.authorName}
                      <Text style={styles.commentDate}>
                        {'  '}
                        {relativeDay(comment.createdAt)}
                        {comment.editedAt ? '  ·  edited' : ''}
                      </Text>
                    </Text>
                    {/* Only your own notes can be changed: each person says
                        their own piece. */}
                    {mine && !editing ? (
                      <Pressable
                        onPress={() => { setEditingNote(comment.id); setNoteEdit(comment.body); }}
                        style={styles.noteEditTap}
                        accessibilityRole="button"
                        accessibilityLabel="Change this note"
                      >
                        <Text style={styles.noteEditLabel}>Edit</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {editing ? (
                    <View style={styles.commentBox}>
                      <TextInput
                        style={[styles.commentInput, styles.noteEditInput]}
                        value={noteEdit}
                        onChangeText={setNoteEdit}
                        multiline
                        autoFocus
                        maxLength={4000}
                        accessibilityLabel="Change the note"
                      />
                      <View style={styles.noteEditActions}>
                        <Pressable
                          onPress={() => removeNote(comment)}
                          style={styles.noteEditTap}
                          accessibilityRole="button"
                          accessibilityLabel="Delete this note"
                        >
                          <Text style={[styles.noteEditLabel, styles.noteDelete]}>Delete</Text>
                        </Pressable>
                        <View style={styles.flexGap} />
                        <Pressable
                          onPress={() => setEditingNote(null)}
                          style={styles.noteEditTap}
                          accessibilityRole="button"
                          accessibilityLabel="Keep the note as it was"
                        >
                          <Text style={[styles.noteEditLabel, styles.noteCancel]}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => saveNoteEdit(comment)}
                          disabled={!noteEdit.trim() || busy}
                          style={[styles.commentSend, (!noteEdit.trim() || busy) && styles.commentSendOff]}
                          accessibilityRole="button"
                          accessibilityLabel="Save the note"
                        >
                          <Text style={[styles.commentSendLabel, (!noteEdit.trim() || busy) && styles.commentSendLabelOff]}>
                            Save
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <LinkedText style={styles.commentBody}>{comment.body}</LinkedText>
                  )}
                </View>
              );
            })}
            {/* One line until it is used, then four. It was a four-line box
                with *Add note* under it on every job, which is a card of mostly
                empty space on a page that is mostly read — so it rests as one
                line and opens to four lines the moment somebody taps it, which
                is the moment the room is needed: this is the only channel by
                which one person tells the other anything, and a slot showing
                eight words of itself gets a message written shorter than it
                needed to be. It stays open while it holds words.

                *Add note* appears with it, and stays a word under the box
                rather than a send arrow beside it: this is not a chat. A note is
                never sent on blur — it is a message to somebody, and a
                half-written one posted because a thumb touched the photo would
                also start the job (`add_comment` moves it to doing).

                The placeholder names what the box is for rather than showing a
                message somebody might have sent. An example reads as something
                already entered — which on the one box holding what the other
                person said is the worst place for it. */}
            <View style={styles.commentBox}>
              <TextInput
                style={[styles.commentInput, !noteOpen && styles.commentInputShut]}
                value={draft}
                onChangeText={changeNote}
                onFocus={() => setNoteFocused(true)}
                onBlur={() => setNoteFocused(false)}
                placeholder="Add a note, or what you did"
                placeholderTextColor={Colors.textMuted}
                multiline
                numberOfLines={noteOpen ? 4 : 1}
                maxLength={4000}
                accessibilityLabel="Add a note"
              />
              {noteOpen ? (
                <View style={styles.commentActions}>
                  <Pressable
                    onPress={handleComment}
                    disabled={!draft.trim() || busy}
                    style={[styles.commentSend, (!draft.trim() || busy) && styles.commentSendOff]}
                    accessibilityRole="button"
                    accessibilityLabel="Add note"
                  >
                    <Text
                      style={[
                        styles.commentSendLabel,
                        (!draft.trim() || busy) && styles.commentSendLabelOff,
                      ]}
                    >
                      Add note
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </Card>
        </View>
  );
}

const styles = StyleSheet.create({
  // A section: the V2 title on the plaster, then its white card. The gap
  // between sections is the V2 screens' 28 (20 here plus the content's 8).
  block: { marginTop: Spacing.xl, gap: Spacing.sm + 2 },
  // Where a page has no cards (`ROW_INSET` is 0 there), the notes sit at its edge.
  card: { gap: Spacing.sm, ...(ROW_INSET === 0 ? { padding: 0 } : null) },
  comment: {
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.xs / 2,
  },
  // The first note sits at the top of its card now that the heading is above
  // the card rather than in it, so a rule over it would divide it from nothing.
  commentFirst: { borderTopWidth: 0, paddingTop: 0 },
  commentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  noteEditTap: { minHeight: MIN_TOUCH_TARGET, minWidth: MIN_TOUCH_TARGET, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.sm },
  noteEditLabel: { fontSize: Typography.sm, fontWeight: Typography.semibold, color: Colors.primary },
  noteDelete: { color: Colors.danger },
  noteCancel: { color: Colors.textSecondary },
  noteEditInput: { minHeight: 96 },
  noteEditActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  flexGap: { flex: 1 },
  commentAuthor: {
    fontSize: Typography.sm,
    fontWeight: Typography.semibold,
    color: Colors.textSecondary,
  },
  commentDate: { fontWeight: Typography.regular, color: Colors.textMuted },
  commentBody: { fontSize: Typography.base, color: Colors.textPrimary },
  commentBox: { gap: Spacing.sm },
  // One line at rest: the box's own padding plus a line of `Typography.base`,
  // at the 48pt a control needs to be tapped.
  commentInputShut: { minHeight: MIN_TOUCH_TARGET, height: MIN_TOUCH_TARGET },
  commentActions: { flexDirection: 'row', justifyContent: 'flex-end' },
  commentInput: {
    // Full width, with the control underneath rather than beside it. Nothing
    // is flexed around it any more, so the `minWidth: 0` that a flexed
    // TextInput needs on web is no longer load-bearing here — it is kept
    // because an <input>'s intrinsic ~20-character width is still what a
    // narrow phone would otherwise measure against.
    //
    // A sunken well with no border, like the shopping box above it. It was the
    // one box on the page drawn plaster-with-a-border, so the page had two
    // styles of box and this one read as a different kind of control.
    minWidth: 0,
    borderRadius: Radius.input,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: Typography.base,
    color: Colors.textPrimary,
    backgroundColor: Colors.sunken,
    // Four lines. `numberOfLines` is an Android-only hint on a multiline
    // TextInput and does nothing on the build people install, so the height is
    // stated: four lines of `Typography.base` plus the vertical padding.
    minHeight: 112,
    maxHeight: 200,
    textAlignVertical: 'top',
  },
  commentSend: {
    minWidth: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.input,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Neutral, not a faded fern — see the note on Button's disabled state. Half
  // strength on this ground is a pale sage that reads as broken.
  commentSendOff: { backgroundColor: Colors.sunken },
  commentSendLabel: {
    fontSize: Typography.sm,
    fontWeight: Typography.semibold,
    color: Colors.white,
  },
  commentSendLabelOff: { color: Colors.textMuted },
});
