import { useState } from 'react';
import { ExternalLink, Image as ImageIcon, Link2, Plus, Trash2, Video } from 'lucide-react';
import { getEmbedVideoUrl, safeExternalUrl } from '../lib/firebase';
import { GuideStep } from '../types/governance';

interface StepGuideBuilderProps {
  steps: GuideStep[];
  onChange: (steps: GuideStep[]) => void;
  maxSteps?: number;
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
      <div className="flex items-center justify-between">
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

      {steps.map((step, idx) => (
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
              className="p-1 text-stone-400 hover:text-red-500 transition-colors"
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
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
              <Video className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                type="url"
                value={step.videoUrl || ''}
                onChange={(e) => updateStep(idx, { videoUrl: e.target.value })}
                placeholder="Optional video URL (YouTube/MP4)"
                className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
              <ImageIcon className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                type="url"
                value={step.imageUrl || ''}
                onChange={(e) => updateStep(idx, { imageUrl: e.target.value })}
                placeholder="Optional image URL"
                className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720]">
              <Link2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <input
                type="url"
                value={step.linkUrl || ''}
                onChange={(e) => updateStep(idx, { linkUrl: e.target.value })}
                placeholder="Optional reference link URL"
                className="w-full text-xs bg-transparent text-stone-900 dark:text-stone-100 focus:outline-none"
              />
            </div>
            <input
              type="text"
              value={step.linkLabel || ''}
              onChange={(e) => updateStep(idx, { linkLabel: e.target.value })}
              placeholder="Optional link label"
              className="px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-[#131720] text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StepGuideViewer({ steps }: { steps: GuideStep[] }) {
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});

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
          const safeImage = safeExternalUrl(step.imageUrl);
          const safeLink = safeExternalUrl(step.linkUrl);

          return (
            <div
              key={idx}
              className="rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[#0B0D12]/60 p-3.5 space-y-2.5"
            >
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-semibold text-[#B38714] dark:text-[#D4AF37] tabular-nums shrink-0">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <h5 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  {step.title}
                </h5>
              </div>
              {step.text && (
                <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed pl-6">
                  {step.text}
                </p>
              )}

              {safeImage && !failedImages[idx] && (
                <div className="pl-6">
                  <img
                    src={safeImage}
                    alt={step.title || `Step ${idx + 1} visual`}
                    referrerPolicy="no-referrer"
                    onError={() => setFailedImages((prev) => ({ ...prev, [idx]: true }))}
                    className="max-h-64 w-auto rounded-lg border border-stone-200 dark:border-stone-800 object-cover"
                  />
                </div>
              )}

              {embedUrl ? (
                <div className="pl-6">
                  <div className="aspect-video max-w-lg rounded-lg overflow-hidden border border-stone-200 dark:border-stone-800 bg-black">
                    <iframe
                      src={embedUrl}
                      title={step.title || `Step ${idx + 1} video`}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              ) : safeVideo ? (
                <div className="pl-6">
                  <video
                    src={safeVideo}
                    controls
                    className="max-h-64 max-w-lg rounded-lg border border-stone-200 dark:border-stone-800 bg-black"
                  />
                </div>
              ) : null}

              {safeLink && (
                <div className="pl-6">
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B38714] dark:text-[#D4AF37] hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    {step.linkLabel || safeLink}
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
