import React, { useState } from 'react';
import { Download, MonitorDown, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  lang?: 'pl' | 'en';
  compact?: boolean;
}

export const PWAInstallButton: React.FC<Props> = ({ lang = 'pl', compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        onClick={handleClick}
        className={`flex items-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm'
        }`}
      >
        <MonitorDown className="w-4 h-4" />
        <span>
          {isInstallable
            ? lang === 'pl'
              ? 'Zainstaluj aplikację'
              : 'Install Desktop App'
            : lang === 'pl'
            ? 'Instaluj jako aplikację'
            : 'Install App'}
        </span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="max-w-md w-full rounded-xl border border-zinc-800 bg-[#0b0b12] p-6 space-y-4 text-zinc-100">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">
                {lang === 'pl' ? 'Instalacja aplikacji Devus Client' : 'Install Devus Client App'}
              </h3>
              <button onClick={() => setShowGuide(false)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-sm text-zinc-300 leading-relaxed">
                1. Kliknij ikonę <strong>Udostępnij</strong> na pasku Safari.<br />
                2. Wybierz <strong>Dodaj do ekranu początkowego</strong>, aby uruchamiać Devus Client jako niezależną aplikację.
              </p>
            ) : (
              <div className="space-y-3 text-sm text-zinc-300 leading-relaxed">
                <p>
                  {lang === 'pl'
                    ? 'Aby zainstalować Devus Client jako okno desktopowe na Windows, macOS lub Linux:'
                    : 'To install Devus Client as a standalone desktop window on Windows, macOS, or Linux:'}
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-zinc-400">
                  <li>
                    {lang === 'pl'
                      ? 'Otwórz aplikację w nowej karcie przeglądarki (poza podglądem iframe), a następnie kliknij ikonę instalacji w pasku adresu Chrome/Edge.'
                      : 'Open the app in a dedicated Chrome/Edge tab and click the Install App icon in the address bar.'}
                  </li>
                  <li>
                    {lang === 'pl'
                      ? 'Lub pobierz gotowy skrypt instalatora systemu Windows / Linux / macOS z zakładki Ustawienia -> Instalator Desktopowy.'
                      : 'Or download the Windows / Linux / macOS desktop installer script from Settings -> Desktop Installer.'}
                  </li>
                </ol>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <a
                href="/api/v1/installer/download/windows"
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 hover:border-violet-500 text-xs font-semibold text-zinc-200"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Windows (.ps1)</span>
              </a>
              <button
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC<{ lang?: 'pl' | 'en' }> = ({ lang = 'pl' }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/50 bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>
        {lang === 'pl'
          ? 'Tryb offline — używana jest zapisana pamięć podręczna.'
          : 'Offline mode — cached data active.'}
      </span>
    </div>
  );
};
