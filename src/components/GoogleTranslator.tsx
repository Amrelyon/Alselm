import { useEffect, useId, useState } from 'react';
import { Globe, X } from 'lucide-react';

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement: new (
          options: {
            pageLanguage: string;
            layout?: number;
            autoDisplay?: boolean;
          },
          elementId: string
        ) => void;
      };
    };
  }
}

function hideTranslateBannerBar() {
  if (document.body.style.top && document.body.style.top !== '0px') {
    document.body.style.top = '0px';
  }
  if (document.body.style.marginTop && document.body.style.marginTop !== '0px') {
    document.body.style.marginTop = '0px';
  }
  const directChildren = Array.from(document.body.children);
  for (const child of directChildren) {
    if (
      child instanceof HTMLElement &&
      child.id !== 'root' &&
      (child.classList.contains('skiptranslate') ||
        child.querySelector('iframe.goog-te-banner-frame, iframe.VIpgJd-ZVi9od-ORHb-OEVmcd'))
    ) {
      child.style.setProperty('display', 'none', 'important');
      child.style.setProperty('visibility', 'hidden', 'important');
      child.style.setProperty('height', '0px', 'important');
    }
  }
}

function checkIsTranslated(): boolean {
  const html = document.documentElement;
  if (html.classList.contains('translated-ltr') || html.classList.contains('translated-rtl')) {
    return true;
  }
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (match && match[1]) {
    const val = decodeURIComponent(match[1]);
    if (val && val !== '/en/en') return true;
  }
  const combos = document.querySelectorAll<HTMLSelectElement>('.goog-te-combo');
  for (const combo of combos) {
    if (combo.value && combo.value !== 'en') return true;
  }
  return false;
}

function clearGoogTransCookies() {
  const host = window.location.hostname;
  const parts = host.split('.');
  const domains = ['', host, `.${host}`];
  if (parts.length >= 2) {
    domains.push(`.${parts.slice(-2).join('.')}`);
  }
  for (const domain of domains) {
    const domainAttr = domain ? `; domain=${domain}` : '';
    document.cookie = `googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domainAttr}`;
  }
  if (window.location.hash.includes('googtrans')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

export function GoogleTranslator() {
  const [loaded, setLoaded] = useState(false);
  const [isTranslated, setIsTranslated] = useState(false);
  const reactId = useId();
  const elementId = `google_translate_${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  useEffect(() => {
    const syncState = () => {
      hideTranslateBannerBar();
      setIsTranslated(checkIsTranslated());
    };

    const initTranslate = () => {
      const container = document.getElementById(elementId);
      if (!container) return;
      if (window.google?.translate?.TranslateElement) {
        container.innerHTML = '';
        new window.google.translate.TranslateElement(
          {
            pageLanguage: 'en',
            autoDisplay: false,
          },
          elementId
        );
        setLoaded(true);
        syncState();
      }
    };

    window.googleTranslateElementInit = initTranslate;

    const existingScript = document.getElementById('google-translate-script');
    if (!existingScript) {
      const script = document.createElement('script');
      script.id = 'google-translate-script';
      script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
      script.async = true;
      script.onerror = () => setLoaded(false);
      document.body.appendChild(script);
    } else if (window.google?.translate?.TranslateElement) {
      initTranslate();
    }

    syncState();

    const bodyObserver = new MutationObserver(() => syncState());
    bodyObserver.observe(document.body, {
      childList: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });

    const htmlObserver = new MutationObserver(() => syncState());
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'lang'],
    });

    const containerEl = document.getElementById(elementId);
    const onSelectChange = () => {
      setTimeout(syncState, 50);
    };
    containerEl?.addEventListener('change', onSelectChange);

    return () => {
      bodyObserver.disconnect();
      htmlObserver.disconnect();
      containerEl?.removeEventListener('change', onSelectChange);
    };
  }, [elementId]);

  const handleResetToEnglish = () => {
    clearGoogTransCookies();

    const frames = document.querySelectorAll<HTMLIFrameElement>(
      'iframe.goog-te-banner-frame, iframe.VIpgJd-ZVi9od-ORHb-OEVmcd'
    );
    for (const frame of frames) {
      try {
        const restoreBtn = frame.contentDocument?.querySelector<HTMLElement>(
          '[id$=".restore"], button[id*="restore"]'
        );
        if (restoreBtn) {
          restoreBtn.click();
        }
      } catch {
        // Cross-origin frame fallback handled below
      }
    }

    const combos = document.querySelectorAll<HTMLSelectElement>('.goog-te-combo');
    for (const combo of combos) {
      const hasEn = Array.from(combo.options).some((opt) => opt.value === 'en');
      combo.value = hasEn ? 'en' : '';
      combo.dispatchEvent(new Event('change', { bubbles: true }));
    }

    setTimeout(() => {
      const stillTranslated =
        document.documentElement.classList.contains('translated-ltr') ||
        document.documentElement.classList.contains('translated-rtl');
      if (stillTranslated) {
        clearGoogTransCookies();
        window.location.reload();
      } else {
        setIsTranslated(false);
      }
    }, 150);
  };

  return (
    <div className="flex items-center gap-2 min-w-0">
      <Globe className="w-4 h-4 text-[#C59B27] dark:text-[#D4AF37] shrink-0" />
      <div className="relative flex-1 min-w-[110px]">
        <div id={elementId} className="w-full" />
        {!loaded && (
          <select
            aria-label="Language fallback selector"
            onChange={(e) => {
              const lang = e.target.value;
              if (!lang) return;
              document.cookie = `googtrans=/en/${lang}; path=/`;
              const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
              if (combo) {
                combo.value = lang;
                combo.dispatchEvent(new Event('change'));
              } else {
                window.location.hash = `#googtrans(en|${lang})`;
                window.location.reload();
              }
            }}
            defaultValue=""
            className="w-full text-xs px-2.5 py-1.5 rounded-lg border border-[#D4AF37]/35 bg-white dark:bg-[#131720] text-stone-800 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37]"
          >
            <option value="" disabled>
              Translate Page...
            </option>
            <option value="en">English</option>
            <option value="ar">العربية (Arabic)</option>
            <option value="fr">Français (French)</option>
            <option value="es">Español (Spanish)</option>
            <option value="de">Deutsch (German)</option>
            <option value="zh-CN">中文 (Chinese)</option>
            <option value="tr">Türkçe (Turkish)</option>
            <option value="ur">اردو (Urdu)</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="pt">Português (Portuguese)</option>
            <option value="ru">Русский (Russian)</option>
            <option value="ja">日本語 (Japanese)</option>
          </select>
        )}
      </div>
      <button
        type="button"
        onClick={handleResetToEnglish}
        title="Return to default English"
        aria-label="Return to default English language"
        className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
          isTranslated
            ? 'border-[#D4AF37]/60 bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] hover:bg-[#D4AF37]/25'
            : 'border-stone-200 dark:border-stone-700 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
