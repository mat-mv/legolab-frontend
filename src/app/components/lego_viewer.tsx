'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, ReactNode, ElementType } from 'react';
import { createPortal } from 'react-dom';
import 'material-icons/iconfont/material-icons.css';

// treat the custom element as a normal component for TypeScript
const BrickViewer = 'brick-viewer' as unknown as ElementType;

// Design settingS
const ACCENT = '#d62d20';        // slider / play button colour
const VIEW_BACKGROUND = '#f0f0f0'; // 3D scene background (brick-viewer default is light blue)
const BAR_BACKGROUND = '#ffffff';
const STEP_DELAY_MS = 600;       // autoplay speed

// Parts of brick-viewer that are not in its public typings
type BrickViewerEl = HTMLElement & {
  step?: number;
  _numConstructionSteps?: number;
  _controls?: { reset: () => void };
  _scene?: { background: { set: (c: string) => void } };
  _animate?: () => void;
};

const iconButton: React.CSSProperties = {
  border: 'none',
  background: 'white',
  borderRadius: 8,
  width: 40,
  height: 40,
  cursor: 'pointer',
  display: 'grid',
  placeItems: 'center',
  boxShadow: '0 1px 4px rgba(0,0,0,0.15)',
};

function CtrlButton({
  icon,
  label,
  onClick,
  disabled,
  filled,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  filled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      style={{
        border: 'none',
        width: 36,
        height: 36,
        borderRadius: filled ? 18 : 8,
        background: filled ? ACCENT : 'transparent',
        color: filled ? 'white' : '#222',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.35 : 1,
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
    >
      <span className="material-icons">{icon}</span>
    </button>
  );
}

/** One brick-viewer with its own custom controls. */
function ViewerWithControls({ src }: { src: string }) {
  const elRef = useRef<BrickViewerEl | null>(null);
  const [last, setLast] = useState(0); // number of steps, 0 = still loading
  const [step, setStepState] = useState(1);
  const [playing, setPlaying] = useState(false);

  const setStep = useCallback(
    (n: number) => {
      const el = elRef.current;
      if (!el || last === 0) return;
      const s = Math.min(Math.max(Math.round(n), 1), last);
      el.step = s;
      setStepState(s);
    },
    [last]
  );

  // Hide the built-in controls, restyle the scene, and read the step count when the model is ready

  useLayoutEffect(() => {
    const root = elRef.current?.shadowRoot;
    if (!root) return;

    const hide = () => {
      const c = root.querySelector<HTMLElement>('#controls');
      if (c) c.style.setProperty('display', 'none', 'important');
    };

  hide();
  // the library renders its controls a moment after creation, so watch for them
  const observer = new MutationObserver(hide);
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}, []);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    // 1. hide brick-viewer's own UI (it lives in the shadow DOM)
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('#controls { display: none !important; }');
      el.shadowRoot!.adoptedStyleSheets = [...el.shadowRoot!.adoptedStyleSheets, sheet];
    } catch {
      /* fallback in onLoaded */
    }

    const onLoaded = () => {
      const hidden = el.shadowRoot?.querySelector('#controls') as HTMLElement | null;
      if (hidden) hidden.style.display = 'none';

      // brick-viewer counts one extra step at the end (the last two positions look the same)
      const total = el._numConstructionSteps ?? 0;
      const lastStep = Math.max(1, total - 1);
      setLast(lastStep);
      setStepState(1);
      el.step = 1; // start with step x

      try {
        el._scene?.background.set(VIEW_BACKGROUND);
        el._animate?.();
      } catch {
        /* cosmetic only */
      }
    };

    el.addEventListener('model-loaded', onLoaded);
    if (el._numConstructionSteps) onLoaded(); // in case it finished before we attached
    return () => el.removeEventListener('model-loaded', onLoaded);
  }, [src]);

  // Autoplay
  useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setStep(step + 1), STEP_DELAY_MS);
    return () => clearTimeout(t);
  }, [playing, step, last, setStep]);

  const togglePlay = () => {
    if (!playing && step >= last) setStep(1);
    setPlaying((p) => !p);
  };

  const loading = last === 0;

  return (
    <div
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); setStep(step + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); setStep(step - 1); }
      }}
      style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', outline: 'none' }}
    >
      {/* 3D view */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <BrickViewer
          ref={elRef}
          src={src}
          style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%' }}
        />
      </div>

      {/* Custom control bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          padding: '6px 10px',
          background: BAR_BACKGROUND,
        }}
      >
        <CtrlButton icon="replay" label="Von vorn" onClick={() => { setPlaying(false); setStep(1); }} disabled={loading} />
        <CtrlButton icon="navigate_before" label="Zurück" onClick={() => setStep(step - 1)} disabled={loading || step <= 1} />
        <span style={{ minWidth: 104, textAlign: 'center', fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
          {loading ? 'Lade …' : `Schritt ${step} / ${last}`}
        </span>
        <CtrlButton icon="navigate_next" label="Weiter" onClick={() => setStep(step + 1)} disabled={loading || step >= last} />
        <CtrlButton icon={playing ? 'pause' : 'play_arrow'} label={playing ? 'Pause' : 'Abspielen'} onClick={togglePlay} disabled={loading} filled />

        {/* Slider: delete this input if you only want buttons */}
        <input
          type="range"
          min={1}
          max={Math.max(last, 1)}
          value={step}
          disabled={loading}
          onChange={(e) => { setPlaying(false); setStep(Number(e.target.value)); }}
          aria-label="Schritt"
          style={{ flex: 1, minWidth: 60, accentColor: ACCENT }}
        />

        <CtrlButton icon="center_focus_strong" label="Kamera zurücksetzen" onClick={() => elRef.current?._controls?.reset()} disabled={loading} />
      </div>
    </div>
  );
}

interface LegoViewerProps {
  src?: string;
  title?: string;
  fallbackText?: ReactNode;
}

export default function LegoViewer({ src, title = 'Bauanleitung', fallbackText }: LegoViewerProps) {
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    import('brick-viewer').then(() => setReady(true));
  }, []);

  // Esc closes the popup, page scroll is locked while it is open
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Keep fullscreen state in sync
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === panelRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else panelRef.current?.requestFullscreen?.();
  };

  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    setOpen(false);
  };

  if (!src) {
    return <div>{fallbackText || 'Keine Anleitung verfügbar.'}</div>;
  }

  const loading = (
    <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: '#666' }}>
      Lade 3D-Viewer...
    </div>
  );

  // The SAME panel element is used in all three states, so the viewer is never remounted
  const cardStyle: React.CSSProperties = {
    position: 'relative',
    width: '100%',
    height: '100%',
    background: '#e9ecef',
    borderRadius: 12,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: hovered ? '0 6px 20px rgba(0,0,0,0.18)' : '0 1px 4px rgba(0,0,0,0.08)',
    transition: 'box-shadow 0.2s',
  };
  const popupStyle: React.CSSProperties = {
    position: 'fixed',
    zIndex: 1001,
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'min(1000px, 92vw)',
    height: 'min(700px, 85vh)',
    background: '#f0f0f0',
    borderRadius: 12,
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
  };
  const fullscreenStyle: React.CSSProperties = {
    ...popupStyle,
    top: 0,
    left: 0,
    transform: 'none',
    width: '100%',
    height: '100%',
    borderRadius: 0,
  };
  const panelStyle = isFullscreen ? fullscreenStyle : open ? popupStyle : cardStyle;

  return (
    // keeps the space on the page reserved while the viewer is expanded
    <div style={{ position: 'relative', width: '100%', height: 500 }}>
      {open && (
        <div
          onClick={close}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1000,
            background: 'rgba(0,0,0,0.3)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        />
      )}

      <div
        ref={panelRef}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={panelStyle}
      >
        {open && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
            }}
          >
            <h2 style={{ margin: 0 }}>{title}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={toggleFullscreen} style={iconButton} aria-label="Vollbild">
                <span className="material-icons">{isFullscreen ? 'fullscreen_exit' : 'fullscreen'}</span>
              </button>
              <button onClick={close} style={iconButton} aria-label="Schließen">
                <span className="material-icons">close</span>
              </button>
            </div>
          </div>
        )}

        <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
          {ready ? <ViewerWithControls src={src} /> : loading}

          {!open && (
            <button
              onClick={() => setOpen(true)}
              aria-label="Vergrößern"
              style={{
                ...iconButton,
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 1,
                opacity: hovered ? 1 : 0.6,
                transition: 'opacity 0.2s',
              }}
            >
              <span className="material-icons">open_in_full</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}