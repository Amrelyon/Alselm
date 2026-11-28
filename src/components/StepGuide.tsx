import { Fragment, useState } from 'react';
import { ExternalLink, Image as ImageIcon, Link2, Plus, Trash2, Video } from 'lucide-react';
import { getEmbedVideoUrl, isDirectVideoFileUrl, safeExternalUrl } from '../lib/firebase';
import { GuideStep } from '../types/governance';

interface StepGuideBuilderProps {
  steps: GuideStep[];
  onChange: (steps: GuideStep[]) => void;
  maxSteps?: number;
}

const URL_TOKEN_REGEX = /((?:https?:\/\/|www\.)[^\s<>"']+)/gi;

export function LinkifiedText({ text }: { text?: string }) {
  if (!text) return null;
  const parts = text.split(URL_TOKEN_REGEX);

  return (
    <>
      {parts.map((part, idx) => {
        if (!part) return null;
        if (/^(?:https?:\/\/|www\.)/i.test(part)) {
          let cleaned = part;
          let trailing = '';
          const matchTrail = cleaned.match(/^(.+?)([.,!?;:)\]]+)$/);
          if (matchTrail) {
            cleaned = matchTrail[1];
            trailing = matchTrail[2];
          }
          const safe = safeExternalUrl(cleaned);
          if (safe) {
            return (
              <Fragment key={idx}>
                <a
                  href={safe}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#9A740B] dark:text-[#D4AF37] underline underline-offset-2 break-all hover:opacity-80"
                >
                  {cleaned}
                </a>
                {trailing}
              </Fragment>
            );
          }
        }
        return <Fragment key={idx}>{part}</Fragment>;
      })}
    </>
  );
}

function getHostnameLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function StepGuideBuilder({ steps, onChange, maxSteps = 12 }: StepGuideBuilderProps) {
  const addStep = () => {
    if (steps.length >= maxSteps) return;
    onChange([...steps, { title: '', text: '', videoUrl: '', imageUrl: '', linkUrl: '', linkLabel: '' }]);
  };

  const updateStep = (index: number, patch: Partial<GuideStep>) => {
    const next = steps.map((s, i) => (i === index ? { ...s, ...patch } : s));
    onChange(next);
  };

  const removeStep = (index: number) => {
    onChange(steps.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
          Step-by-Step Guide ({steps.length}/{maxSteps})
        </span>
        <button
          type="button"
          onClick={addStep}
          disabled={steps.length >= maxSteps}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/25 transition-colors disabled:opacity-40 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Step
        </button>
      </div>

      {steps.length === 0 && (
        <p className="text-xs text-stone-500 dark:text-stone-400">
          Add structured steps with text and optional video, image, or reference links.
        </p>
      )}

      {steps.map((step, idx) => {
        const videoRaw = (step.videoUrl || '').trim();
        const videoEmbed = videoRaw ? getEmbedVideoUrl(videoRaw) : null;
        const videoSafe = videoRaw ? safeExternalUrl(videoRaw) : null;
        const linkRaw = (step.linkUrl || '').trim();
        const linkSafe = linkRaw ? safeExternalUrl(linkRaw) : null;
        const imageRaw = (step.imageUrl || '').trim();
        const imageSafe = imageRaw ? safeExternalUrl(imageRaw) : null;

        return (
          <div
            key={idx}
            className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0B0D12]/70 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-semibold text-[#B38714] dark:text-[#D4AF37]">
                Step {String(idx + 1).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => removeStep(idx)}
                className="p-1 text-stone-400 hover:text-red-500 transition-colors cursor-pointer"
                aria-label={`Remove step ${idx + 1}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <input
              type="text"
              value={step.title}
              onChange={(e) => updateStep(idx, { title: e.target.value })}
              placeholder={`Step ${idx + 1} title`}
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />

            <textarea
              rows={2}
              value={step.text}
              onChange={(e) => updateStep(idx, { text: e.target.value })}
              placeholder="Describe this step in detail..."
              className="w-full px-3 py-1.5 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
                  <Video className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <input
                    type="text"
                    inputMode="url"
                    value={step.videoUrl || ''}
                    onChange={(e) => updateStep(idx, { videoUrl: e.target.value })}
                    placeholder="Video URL (YouTube, Shorts, Vimeo, MP4)"
                    className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                  />
                </div>
                {videoRaw && (
                  <div
                    className={`text-[11px] px-1 ${
                      videoSafe
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {videoEmbed
                      ? 'Embedded video player ready'
                      : videoSafe
                      ? isDirectVideoFileUrl(videoSafe)
                        ? 'Direct video file ready'
                        : 'Video link ready'
                      : 'Enter a valid web URL (e.g. https://youtu.be/...)'}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
                  <ImageIcon className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <input
                    type="text"
                    inputMode="url"
                    value={step.imageUrl || ''}
                    onChange={(e) => updateStep(idx, { imageUrl: e.target.value })}
                    placeholder="Optional image URL"
                    className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                  />
                </div>
                {imageRaw && !imageSafe && (
                  <div className="text-[11px] px-1 text-amber-600 dark:text-amber-400">
                    Enter a valid image web URL
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
                  <Link2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <input
                    type="text"
                    inputMode="url"
                    value={step.linkUrl || ''}
                    onChange={(e) => updateStep(idx, { linkUrl: e.target.value })}
                    placeholder="Optional reference link URL"
                    className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
                  />
                </div>
                {linkRaw && !linkSafe && (
                  <div className="text-[11px] px-1 text-amber-600 dark:text-amber-400">
                    Enter a valid web link URL
                  </div>
                )}
              </div>
              <input
                type="text"
                value={step.linkLabel || ''}
                onChange={(e) => updateStep(idx, { linkLabel: e.target.value })}
                placeholder="Optional link label"
                className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] self-start"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StepGuideViewer({ steps }: { steps: GuideStep[] }) {
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [failedVideos, setFailedVideos] = useState<Record<number, boolean>>({});

  if (!steps || steps.length === 0) return null;

  return (
    <div className="space-y-3 pt-2">
      <div className="text-xs font-semibold text-stone-500 dark:text-stone-400 tracking-wide">
        Step-by-Step Guide ({steps.length})
      </div>
      <div className="space-y-3">
        {steps.map((step, idx) => {
          const embedUrl = getEmbedVideoUrl(step.videoUrl);
          const safeVideo = safeExternalUrl(step.videoUrl);
          const isDirectVideo = safeVideo ? isDirectVideoFileUrl(safeVideo) : false;
          const safeImage = safeExternalUrl(step.imageUrl);
          const safeLink = safeExternalUrl(step.linkUrl);

          return (
            <div
              key={idx}
              className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[#0B0D12]/60 p-3.5 space-y-2.5 min-w-0"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#B38714] dark:text-[#D4AF37] tabular-nums shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <h5 className="text-sm font-semibold text-stone-900 dark:text-stone-100 break-words min-w-0">
                  {step.title}
                </h5>
              </div>

              {step.text && (
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed sm:pl-6 whitespace-pre-line break-words">
                  <LinkifiedText text={step.text} />
                </p>
              )}

              {safeImage && (
                <div className="sm:pl-6">
                  {!failedImages[idx] ? (
                    <a
                      href={safeImage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block max-w-full"
                    >
                      <img
                        src={safeImage}
                        alt={step.title || `Step ${idx + 1} visual`}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => ({ ...prev, [idx]: true }))}
                        className="max-h-72 w-auto max-w-full rounded-lg border border-stone-200 dark:border-stone-800 object-cover"
                      />
                    </a>
                  ) : (
                    <a
                      href={safeImage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:border-[#D4AF37] transition-colors max-w-full"
                    >
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Open Image ({getHostnameLabel(safeImage)})</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>
              )}

              {embedUrl && safeVideo ? (
                <div className="sm:pl-6 space-y-1.5">
                  <div className="aspect-video w-full max-w-xl rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800 bg-black">
                    <iframe
                      src={embedUrl}
                      title={step.title || `Step ${idx + 1} video`}
                      className="w-full h-full border-0"
                      referrerPolicy="strict-origin-when-cross-origin"
                      loading="lazy"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                  </div>
                  <div>
                    <a
                      href={safeVideo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>Open video on {getHostnameLabel(safeVideo)}</span>
                    </a>
                  </div>
                </div>
              ) : safeVideo && isDirectVideo && !failedVideos[idx] ? (
                <div className="sm:pl-6 space-y-1.5">
                  <video
                    src={safeVideo}
                    controls
                    playsInline
                    preload="metadata"
                    onError={() => setFailedVideos((prev) => ({ ...prev, [idx]: true }))}
                    className="max-h-72 w-full max-w-xl rounded-lg border border-stone-200 dark:border-stone-800 bg-black"
                  />
                  <div>
                    <a
                      href={safeVideo}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:underline"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>Open direct video link</span>
                    </a>
                  </div>
                </div>
              ) : safeVideo ? (
                <div className="sm:pl-6">
                  <a
                    href={safeVideo}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:border-[#D4AF37] transition-colors max-w-full"
                  >
                    <Video className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Watch Video on {getHostnameLabel(safeVideo)}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
              ) : null}

              {safeLink && (
                <div className="sm:pl-6">
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] text-xs font-medium text-[#9A740B] dark:text-[#D4AF37] hover:border-[#D4AF37] transition-colors max-w-full"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{step.linkLabel || getHostnameLabel(safeLink)}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
