/*
 * Create Post (Design Spec §10.5).
 *
 * Distraction-free composer, upload progress, visibility selector, draft kept in
 * localStorage, and — the important one — a failed publish keeps the text and
 * offers retry instead of dumping the user back to an empty box (§10.5 "Failure").
 * Poll/More stay behind a flag because MVP scope is text/image/video (§10.5 note).
 */

import { useEffect, useRef, useState } from 'react';
import { createPost, setMediaAltText, uploadMedia } from '../../api/client';
import type { Media } from '../../api/types';
import { track } from '../../analytics/analytics';
import { navigate } from '../router';
import { useSubmit } from '../../lib/hooks';
import { cx } from '../../lib/format';
import { session } from '../../state/session';
import { Icon } from '../../design-system/Icon';
import { Button, IconButton, ProgressBar, TextArea } from '../../components/foundation';
import { InlineError, toast } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { MediaBlock } from '../../components/social/PostCard';

const MAX = 500;
const DRAFT_KEY = 'aura.draft.v1';

type Visibility = 'everyone' | 'followers';

export default function Create() {
  const [text, setText] = useState(() => localStorage.getItem(DRAFT_KEY) ?? '');
  const [media, setMedia] = useState<Media | null>(null);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<Visibility>('everyone');
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<(() => void) | null>(null);
  const polls = session.useSelector((s) => s.flags.composerPolls);
  const submit = useSubmit(createPost);

  useEffect(() => {
    areaRef.current?.focus();
  }, []);

  // Local draft (§10.5 "Draft", §24 "preserve drafts").
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(DRAFT_KEY, text), 400);
    return () => clearTimeout(t);
  }, [text]);

  const remaining = MAX - text.length;
  const overLimit = remaining < 0;
  const valid = text.trim().length > 0 && !overLimit && uploadPct === null;

  /**
   * Attach media (§10.5 "Media").
   *
   * The file goes straight from the browser to object storage through a pre-signed
   * URL the server issues — it never passes through the API, and the browser never
   * holds storage credentials. Progress is the real transfer, not a timer.
   */
  const attach = (kind: 'image' | 'video') => {
    const input = fileRef.current;
    if (!input) return;
    input.accept = kind === 'video' ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp,image/gif';
    input.value = ''; // Re-picking the same file must still fire `change`.
    input.click();
  };

  const onFilePicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    let cancelled = false;
    abortRef.current = () => {
      cancelled = true;
    };

    setUploadError(null);
    setUploadPct(0);
    try {
      const uploaded = await uploadMedia(file, {
        onProgress: (pct) => !cancelled && setUploadPct(pct),
      });
      // A cancel that lands mid-upload still completes server-side; dropping the
      // reference is honest about that rather than pretending it was undone.
      if (cancelled) return;
      setMedia(uploaded);
    } catch (error) {
      if (!cancelled) setUploadError((error as Error).message);
    } finally {
      abortRef.current = null;
      setUploadPct(null);
    }
  };

  const publish = async () => {
    const created = await submit.run({ text, media });
    if (!created) return; // Text is still in state — nothing lost.
    track('post_created', { hasMedia: Boolean(media), visibility, length: text.length });
    localStorage.removeItem(DRAFT_KEY);
    setText('');
    setMedia(null);
    toast('Posted. It’s live on your profile.', { tone: 'success' });
    navigate(`/post/${created.id}`, { replace: true });
  };

  return (
    <>
      <TopAppBar
        back
        title={<span className="t-h3">New post</span>}
        actions={
          <Button size="sm" disabled={!valid} loading={submit.pending} onClick={publish}>
            Post
          </Button>
        }
      />

      <div className="composer">
        <TextArea
          ref={areaRef}
          className="composer-area"
          value={text}
          rows={6}
          aria-label="What did you figure out?"
          placeholder="What did you figure out, make or learn? The messy version counts."
          onChange={(e) => setText(e.target.value)}
        />

        <input ref={fileRef} type="file" hidden onChange={onFilePicked} />

        {uploadPct !== null && (
          <div className="upload">
            <div className="upload-line t-caption">
              <Icon name="image" size={14} />
              <span>Uploading… {Math.round(uploadPct)}%</span>
              <button
                type="button"
                className="link-btn t-label"
                onClick={() => {
                  abortRef.current?.();
                  setUploadPct(null);
                }}
              >
                Cancel
              </button>
            </div>
            <ProgressBar value={uploadPct} label="Upload progress" />
          </div>
        )}

        {uploadError && <InlineError message={uploadError} />}

        {media && (
          <div className="composer-media">
            <MediaBlock media={media} priority />
            <div className="composer-media-bar">
              <label className="alt-field">
                <span className="t-label">Alt text</span>
                <input
                  className="input"
                  value={media.alt}
                  placeholder="Describe this for people using a screen reader"
                  onChange={(e) => setMedia({ ...media, alt: e.target.value })}
                  onBlur={() => {
                    // Failing to save alt text must not block publishing, so this is
                    // deliberately fire-and-forget; the post still carries the image.
                    if (media.id) void setMediaAltText(media.id, media.alt).catch(() => undefined);
                  }}
                />
              </label>
              <IconButton name="close" size="sm" label="Remove media" onClick={() => setMedia(null)} />
            </div>
            {!media.alt.trim() && (
              <p className="t-caption dim composer-alt-hint">
                <Icon name="warning" size={13} /> Adding alt text means more people can actually see this.
              </p>
            )}
          </div>
        )}

        <div className="composer-tools">
          <button type="button" className="tool" onClick={() => attach('image')} disabled={uploadPct !== null}>
            <Icon name="image" size={19} />
            <span className="t-label">Photo</span>
          </button>
          <button type="button" className="tool" onClick={() => attach('video')} disabled={uploadPct !== null}>
            <Icon name="video" size={19} />
            <span className="t-label">Video</span>
          </button>
          {polls && (
            <button type="button" className="tool" onClick={() => toast('Polls are stubbed in this prototype.')}>
              <Icon name="poll" size={19} />
              <span className="t-label">Poll</span>
            </button>
          )}
          <span className={cx('char-count', 't-caption', remaining < 60 && 'is-low', overLimit && 'is-over')}>
            {remaining}
          </span>
        </div>

        <fieldset className="visibility">
          <legend className="t-label">Who can see this?</legend>
          <div className="chip-row">
            {([
              { id: 'everyone', label: 'Everyone', icon: 'globe' },
              { id: 'followers', label: 'Followers only', icon: 'lock' },
            ] as const).map((v) => (
              <button
                key={v.id}
                type="button"
                className={cx('chip', visibility === v.id && 'is-selected')}
                aria-pressed={visibility === v.id}
                onClick={() => setVisibility(v.id)}
              >
                <Icon name={v.icon} size={14} />
                {v.label}
              </button>
            ))}
          </div>
        </fieldset>

        {submit.error && (
          <InlineError message={`${submit.error} Your text is saved.`} onRetry={publish} />
        )}

        <p className="t-caption dim composer-note">
          Media goes through a quick processing check before everyone sees it.
        </p>
      </div>
    </>
  );
}
