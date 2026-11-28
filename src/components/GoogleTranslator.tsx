import { useEffect, useState } from 'react';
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

interface LanguageOption {
  code: string;
  label: string;
}

const DEFAULT_LANGUAGES: LanguageOption[] = [
  { code: 'ar', label: 'العربية (Arabic)' },
  { code: 'zh-CN', label: '中文 (简体) (Chinese Simplified)' },
  { code: 'zh-TW', label: '中文 (繁體) (Chinese Traditional)' },
  { code: 'nl', label: 'Nederlands (Dutch)' },
  { code: 'en', label: 'English' },
  { code: 'fr', label: 'Français (French)' },
  { code: 'de', label: 'Deutsch (German)' },
  { code: 'el', label: 'Ελληνικά (Greek)' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'id', label: 'Bahasa Indonesia (Indonesian)' },
  { code: 'it', label: 'Italiano (Italian)' },
  { code: 'ja', label: '日本語 (Japanese)' },
  { code: 'ko', label: '한국어 (Korean)' },
  { code: 'ms', label: 'Bahasa Melayu (Malay)' },
  { code: 'fa', label: 'فارسی (Persian)' },
  { code: 'pl', label: 'Polski (Polish)' },
  { code: 'pt', label: 'Português (Portuguese)' },
  { code: 'ru', label: 'Русский (Russian)' },
  { code: 'es', label: 'Español (Spanish)' },
  { code: 'sw', label: 'Kiswahili (Swahili)' },
  { code: 'sv', label: 'Svenska (Swedish)' },
  { code: 'th', label: 'ไทย (Thai)' },
  { code: 'tr', label: 'Türkçe (Turkish)' },
  { code: 'uk', label: 'Українська (Ukrainian)' },
  { code: 'ur', label: 'اردو (Urdu)' },
  { code: 'vi', label: 'Tiếng Việt (Vietnamese)' },
];

const HOST_ID = 'alselm-google-translate-host';
const SCRIPT_ID = 'google-translate-script';

function ensureTranslateHost(): HTMLElement {
  let host = document.getElementById(HOST_ID);
  if (!host) {
    host = document.createElement('div');
    host.id = HOST_ID;
    host.className = 'notranslate';
    host.setAttribute('aria-hidden', 'true');
    host.style.position = 'fixed';
    host.style.left = '-9999px';
    host.style.top = '0px';
    host.style.width = '200px';
    host.style.height = '40px';
    host.style.overflow = 'hidden';
    host.style.opacity = '0';
    host.style.pointerEvents = 'none';
    document.body.appendChild(host);
  }
  return host;
}

function getTranslateCombo(): HTMLSelectElement | null {
  return document.querySelector<HTMLSelectElement>(`#${HOST_ID} .goog-te-combo, .goog-te-combo`);
}

function readLanguagesFromCombo(): LanguageOption[] {
  const combo = getTranslateCombo();
  if (!combo || combo.options.length <= 1) return DEFAULT_LANGUAGES;
  const list: LanguageOption[] = [];
  for (const opt of Array.from(combo.options)) {
    if (!opt.value) continue;
    list.push({
      code: opt.value,
      label: (opt.textContent || opt.label || opt.value).trim(),
    });
  }
  return list.length > 0 ? list : DEFAULT_LANGUAGES;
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
      child.id !== HOST_ID &&
      (child.classList.contains('skiptranslate') ||
        child.querySelector('iframe.goog-te-banner-frame, iframe.VIpgJd-ZVi9od-ORHb-OEVmcd'))
    ) {
      child.style.setProperty('display', 'none', 'important');
      child.style.setProperty('visibility', 'hidden', 'important');
      child.style.setProperty('height', '0px', 'important');
    }
  }
}

function getCurrentTranslatedLang(): string {
  const combo = getTranslateCombo();
  if (combo && combo.value && combo.value !== 'en') {
    return combo.value;
  }
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (match && match[1]) {
    const val = decodeURIComponent(match[1]);
    const parts = val.split('/').filter(Boolean);
    const target = parts[parts.length - 1];
    if (target && target !== 'en') return target;
  }
  if (
    document.documentElement.classList.contains('translated-ltr') ||
    document.documentElement.classList.contains('translated-rtl')
  ) {
    return document.documentElement.lang || 'translated';
  }
  return '';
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

function initGlobalGoogleTranslateEngine() {
  const host = ensureTranslateHost();
  if (!window.google?.translate?.TranslateElement) return;
  if (host.querySelector('.goog-te-combo')) return;
  host.innerHTML = '';
  new window.google.translate.TranslateElement(
    {
      pageLanguage: 'en',
      autoDisplay: false,
    },
    HOST_ID
  );
}

export function GoogleTranslator() {
  const [languages, setLanguages] = useState<LanguageOption[]>(() => readLanguagesFromCombo());
  const [selectedLang, setSelectedLang] = useState<string>(() => getCurrentTranslatedLang());

  useEffect(() => {
    ensureTranslateHost();

    const syncState = () => {
      hideTranslateBannerBar();
      const available = readLanguagesFromCombo();
      setLanguages((prev) => (available.length !== prev.length ? available : prev));
      setSelectedLang(getCurrentTranslatedLang());
    };

    window.googleTranslateElementInit = () => {
      initGlobalGoogleTranslateEngine();
      syncState();
      setTimeout(syncState, 250);
    };

    const existingScript = document.getElementById(SCRIPT_ID);
    if (!existingScript) {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
      script.async = true;
      document.body.appendChild(script);
    } else if (window.google?.translate?.TranslateElement) {
      initGlobalGoogleTranslateEngine();
    }

    syncState();

    const hostEl = ensureTranslateHost();
    const hostObserver = new MutationObserver(() => syncState());
    hostObserver.observe(hostEl, { childList: true, subtree: true });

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

    return () => {
      hostObserver.disconnect();
      bodyObserver.disconnect();
      htmlObserver.disconnect();
    };
  }, []);

  const handleSelectLanguage = (lang: string) => {
    if (!lang) return;
    if (lang === 'en') {
      handleResetToEnglish();
      return;
    }

    setSelectedLang(lang);
    document.cookie = `googtrans=/en/${lang}; path=/`;

    initGlobalGoogleTranslateEngine();
    const combo = getTranslateCombo();
    if (combo) {
      combo.value = lang;
      combo.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(hideTranslateBannerBar, 150);
    } else {
      window.location.hash = `#googtrans(en|${lang})`;
      window.location.reload();
    }
  };

  const handleResetToEnglish = () => {
    clearGoogTransCookies();
    setSelectedLang('');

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

    const combo = getTranslateCombo();
    if (combo) {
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
        setSelectedLang('');
      }
    }, 180);
  };

  const isTranslated = Boolean(selectedLang && selectedLang !== 'en');

  return (
    <div className="flex items-center gap-2 min-w-0 notranslate" translate="no">
      <Globe className="w-4 h-4 text-[#C59B27] dark:text-[#D4AF37] shrink-0" />
      <select
        aria-label="Translate page language"
        value={selectedLang}
        onChange={(e) => handleSelectLanguage(e.target.value)}
        className="flex-1 min-w-[120px] w-full text-sm md:text-xs px-2.5 py-2 md:py-1.5 rounded-lg border border-[#D4AF37]/40 bg-white dark:bg-[#131720] text-stone-800 dark:text-stone-100 focus:outline-none focus:ring-1 focus:ring-[#D4AF37] cursor-pointer"
      >
        <option value="" disabled>
          Select Language...
        </option>
        {languages.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={handleResetToEnglish}
        title="Return to default English"
        aria-label="Return to default English language"
        className={`p-2 md:p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer ${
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
