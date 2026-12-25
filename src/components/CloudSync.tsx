import React, { useEffect, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { Cloud, CloudDownload, CloudUpload, Loader2, LogIn, LogOut, X } from 'lucide-react';
import {
  CloudGameSnapshot,
  auth,
  googleProvider,
  loadGameFromCloud,
  saveGameToCloud,
} from '../firebase';

interface CloudSyncProps {
  currentSnapshot: CloudGameSnapshot | null;
  onLoadCloud: (snapshot: CloudGameSnapshot) => void;
  variant: 'title' | 'popover';
  onClose?: () => void;
}

export const CloudSync: React.FC<CloudSyncProps> = ({
  currentSnapshot,
  onLoadCloud,
  variant,
  onClose,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, nextUser => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const runTask = async (task: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setIsError(false);
    try {
      const result = await task();
      setMessage(result);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      setIsError(true);
      if (raw.includes('popup-closed-by-user') || raw.includes('cancelled-popup-request')) {
        setMessage('Login cancelado.');
      } else if (raw.includes('Quota exceeded')) {
        setMessage('Cota diária da nuvem atingida. Tente novamente amanhã.');
      } else {
        setMessage('Falha na nuvem. Verifique o login e tente novamente.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = () =>
    runTask(async () => {
      await signInWithPopup(auth, googleProvider);
      return 'Conectado com Google.';
    });

  const handleSave = () => {
    if (!user || !currentSnapshot) return;
    void runTask(async () => {
      await saveGameToCloud(user.uid, currentSnapshot);
      return 'Salvo na nuvem.';
    });
  };

  const handleLoad = () => {
    if (!user) return;
    void runTask(async () => {
      const loaded = await loadGameFromCloud(user.uid);
      if (!loaded) return 'Nenhuma partida salva na nuvem.';
      onLoadCloud(loaded);
      onClose?.();
      return 'Partida carregada da nuvem.';
    });
  };

  const handleSignOut = () =>
    runTask(async () => {
      await signOut(auth);
      return 'Desconectado.';
    });

  if (variant === 'title') {
    return (
      <div className="mt-4 pt-3.5 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 mr-1">
            <Cloud className="w-3.5 h-3.5 text-sky-400" />
            Nuvem
          </span>

          {!authReady ? (
            <span className="text-xs text-slate-500">Verificando conta...</span>
          ) : !user ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleSignIn}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#12294d] hover:bg-[#193766] disabled:opacity-60 border border-white/15 text-slate-100 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              Entrar com Google
            </button>
          ) : (
            <>
              <span className="text-xs text-slate-300 truncate max-w-[160px]">
                {user.displayName || user.email}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleLoad}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#12294d] hover:bg-[#193766] disabled:opacity-60 border border-sky-400/35 text-sky-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="w-3.5 h-3.5" />
                )}
                Carregar da nuvem
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleSignOut}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair
              </button>
            </>
          )}
        </div>

        {message && (
          <p
            role={isError ? 'alert' : 'status'}
            title="Clique para fechar"
            onClick={() => setMessage('')}
            className={`mt-1.5 text-xs cursor-pointer ${
              isError ? 'text-amber-400 hover:text-amber-300' : 'text-emerald-400'
            }`}
          >
            {message}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="pointer-events-auto fixed top-14 right-4 z-30 w-[300px] max-w-[92vw] bg-[#081326] border border-white/15 rounded-lg shadow-2xl overflow-hidden">
      <div className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/10">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
          <Cloud className="w-3.5 h-3.5 text-sky-400" />
          Salvamento na Nuvem
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de nuvem"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-2.5">
        {!authReady ? (
          <div className="text-xs text-slate-400 py-2">Verificando autenticação...</div>
        ) : !user ? (
          <>
            <p className="text-xs text-slate-300 leading-relaxed">
              Entre com sua conta Google para salvar e retomar sua central de operações em qualquer
              dispositivo.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleSignIn}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogIn className="w-3.5 h-3.5" />}
              Entrar com Google
            </button>
          </>
        ) : (
          <>
            <div className="text-xs text-slate-400 truncate">
              Conta: <span className="text-slate-100 font-medium">{user.displayName || user.email}</span>
            </div>

            {currentSnapshot && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSave}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                Salvar na nuvem
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleLoad}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md bg-[#12294d] hover:bg-[#193766] disabled:opacity-60 border border-white/15 text-slate-100 text-xs font-medium transition-colors cursor-pointer"
            >
              <CloudDownload className="w-3.5 h-3.5" />
              Carregar da nuvem
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-md bg-transparent hover:bg-white/5 text-slate-400 hover:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair da conta
            </button>
          </>
        )}

        {message && (
          <p
            role={isError ? 'alert' : 'status'}
            title="Clique para fechar"
            onClick={() => setMessage('')}
            className={`text-xs cursor-pointer pt-1 ${
              isError ? 'text-amber-400 hover:text-amber-300' : 'text-emerald-400'
            }`}
          >
            {message}
          </p>
        )}
      </div>
    </div>
  );
};
