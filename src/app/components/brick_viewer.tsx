"use client";

import { CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import styles from "./BrickViewer.module.css";

// brick-viewer ist eine Web Component -> JSX-Typ für <brick-viewer> bekannt machen
declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "brick-viewer": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        step?: number;
      };
    }
  }
}

interface BrickViewerProps {
  src: string;        // relative URL aus Strapi, z. B. "/uploads/EV_3_Veronika_….mpd"
  height?: number;    // Höhe in px
  title?: string;     // Titel in der Kopfzeile des Popups
}

export default function BrickViewer({ src, height = 500, title = "Bauanleitung" }: Readonly<BrickViewerProps>) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Erst im Browser laden: das Paket greift auf window/customElements zu.
    // Der Modul-Cache verhindert eine doppelte Registrierung.
    import("brick-viewer")
      .then(() => setReady(true))
      .catch(() => setError(true));
  }, []);

  if (error) return <p>Die 3D-Bauanleitung konnte nicht geladen werden.</p>;
  if (!ready) return <p>3D-Bauanleitung wird geladen …</p>;

  // Der <brick-viewer> selbst steckt im Player (Karte, Popup, Vollbild, Steuerleiste)
  return <Player src={src} height={height} title={title} />;
}

/* ==========================================================================
   Ab hier: eigene Oberfläche (Styles in BrickViewer.module.css)
   ========================================================================== */

const STEP_DELAY_MS = 600; // Autoplay-Geschwindigkeit

// Teile von brick-viewer, die nicht in den offiziellen Typen stehen (geprüft für Version 1.0.0)
type BrickViewerEl = HTMLElement & {
  step?: number;
  _numConstructionSteps?: number;
  _controls?: { reset: () => void };
  _scene?: { background: { set: (c: string) => void } };
  _animate?: () => void;
};

/** Blendet die eingebaute Steuerung von brick-viewer aus (sie liegt im Shadow DOM). */
function hideDefaultControls(el: HTMLElement) {
  const root = el.shadowRoot;
  if (!root) return () => {};

  const hide = () => {
    const c = root.querySelector<HTMLElement>("#controls");
    if (c) c.style.setProperty("display", "none", "important");
  };

  hide();
  // Die Library rendert ihre Steuerung einen Moment nach dem Erzeugen, deshalb beobachten
  const observer = new MutationObserver(hide);
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Hintergrundfarbe der 3D-Szene: --area der Seite, sonst helles Grau */
function sceneBackground() {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--area").trim();
  return v || "#f0f0f0";
}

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
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={filled ? `${styles.ctrlBtn} ${styles.ctrlBtnFilled}` : styles.ctrlBtn}
    >
      <span className="material-symbols-outlined">{icon}</span>
    </button>
  );
}

/** Eigene Steuerleiste: Schritt zurück/vor, Zähler, Autoplay, Slider, Kamera zurücksetzen */
function ViewerControls({ viewerEl }: Readonly<{ viewerEl: BrickViewerEl | null }>) {
  const [last, setLast] = useState(0); // Anzahl der Schritte, 0 = Modell lädt noch
  const [step, setStepState] = useState(1);
  const [playing, setPlaying] = useState(false);

  const setStep = useCallback(
    (n: number) => {
      if (!viewerEl || last === 0) return;
      const s = Math.min(Math.max(Math.round(n), 1), last);
      viewerEl.step = s;
      setStepState(s);
    },
    [viewerEl, last]
  );

  // Schrittzahl lesen, bei Schritt 1 starten, Anzeige mit dem Element synchron halten
  useEffect(() => {
    if (!viewerEl) return;
    const el = viewerEl;

    // brick-viewer zählt einen Schritt zu viel (die letzten zwei Positionen sehen gleich aus)
    const lastStepOf = () => Math.max(1, (el._numConstructionSteps ?? 1) - 1);

    const syncFromElement = () => {
      const s = Number(el.step);
      if (s) setStepState(Math.min(s, lastStepOf()));
    };
    const stepObserver = new MutationObserver(syncFromElement);
    stepObserver.observe(el, { attributes: true, attributeFilter: ["step"] });

    const onLoaded = () => {
      setLast(lastStepOf());
      el.step = 1;
      setStepState(1);
      try {
        el._scene?.background.set(sceneBackground());
        el._animate?.();
      } catch {
        /* nur Optik */
      }
    };

    el.addEventListener("model-loaded", onLoaded);
    if (el._numConstructionSteps) onLoaded(); // falls das Modell schon geladen ist

    return () => {
      el.removeEventListener("model-loaded", onLoaded);
      stepObserver.disconnect();
    };
  }, [viewerEl]);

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

  // Pfeiltasten links/rechts (der 3D-Bereich ist fokussierbar)
  useEffect(() => {
    const host = viewerEl?.parentElement;
    if (!host) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setStep(step + 1);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setStep(step - 1);
      }
    };
    host.addEventListener("keydown", onKey);
    return () => host.removeEventListener("keydown", onKey);
  }, [viewerEl, step, setStep]);

  const togglePlay = () => {
    if (!playing && step >= last) setStep(1);
    setPlaying((p) => !p);
  };

  const loading = last === 0;

  return (
    <div className={styles.bar}>
      <CtrlButton
        icon="replay"
        label="Von vorn"
        onClick={() => {
          setPlaying(false);
          setStep(1);
        }}
        disabled={loading}
      />
      <CtrlButton
        icon="navigate_before"
        label="Zurück"
        onClick={() => setStep(step - 1)}
        disabled={loading || step <= 1}
      />
      <span className={styles.counter}>{loading ? "Lade …" : `Schritt ${step} / ${last}`}</span>
      <CtrlButton
        icon="navigate_next"
        label="Weiter"
        onClick={() => setStep(step + 1)}
        disabled={loading || step >= last}
      />
      <CtrlButton
        icon={playing ? "pause" : "play_arrow"}
        label={playing ? "Pause" : "Abspielen"}
        onClick={togglePlay}
        disabled={loading}
        filled
      />

      {/* Slider: diese Zeile löschen, wenn nur Buttons gewünscht sind */}
      <input
        type="range"
        className={styles.slider}
        min={1}
        max={Math.max(last, 1)}
        value={step}
        disabled={loading}
        onChange={(e) => {
          setPlaying(false);
          setStep(Number(e.target.value));
        }}
        aria-label="Schritt"
      />

      <CtrlButton
        icon="center_focus_strong"
        label="Kamera zurücksetzen"
        onClick={() => viewerEl?._controls?.reset()}
        disabled={loading}
      />
    </div>
  );
}

/**
 * Karte, Popup, Vollbild und Steuerleiste um den <brick-viewer>.
 * Es gibt nur EINEN Viewer: Karte, Popup und Vollbild sind nur verschiedene CSS-Zustände
 * desselben Elements, das Modell wird also nicht neu geladen.
 */
function Player({ src, height, title }: Readonly<{ src: string; height: number; title: string }>) {
  const [open, setOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [viewerEl, setViewerEl] = useState<BrickViewerEl | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const stopHiding = useRef<() => void>(() => {});

  // Referenz auf das <brick-viewer>-Element; blendet sofort die eingebaute Steuerung aus
  const attachViewer = useCallback((node: HTMLElement | null) => {
    stopHiding.current();
    stopHiding.current = node ? hideDefaultControls(node) : () => {};
    setViewerEl(node as BrickViewerEl | null);
  }, []);

  // Vollbild gibt es nicht überall (z. B. nicht auf dem iPhone)
  useEffect(() => {
    setCanFullscreen(!!document.fullscreenEnabled);
  }, []);

  // Esc schließt das Popup, die Seite dahinter scrollt nicht
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  // Vollbild-Status synchron halten (auch wenn der Nutzer es mit Esc verlässt)
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === panelRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else panelRef.current?.requestFullscreen?.();
  };

  const close = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    setOpen(false);
  };

  const panelClass = [
    styles.panel,
    open ? styles.panelPopup : "",
    isFullscreen ? styles.panelFullscreen : "",
  ].join(" ");

  return (
    <div className={styles.wrapper} style={{ "--viewer-height": `${height}px` } as CSSProperties}>
      {open && <div className={styles.backdrop} onClick={close} />}

      <div ref={panelRef} className={panelClass}>
        {open && (
          <div className={styles.header}>
            <h2 className={styles.title}>{title}</h2>
            <div className={styles.headerButtons}>
              {canFullscreen && (
                <button
                  type="button"
                  className={styles.iconButton}
                  onClick={toggleFullscreen}
                  aria-label="Vollbild"
                >
                  <span className="material-symbols-outlined">
                    {isFullscreen ? "fullscreen_exit" : "fullscreen"}
                  </span>
                </button>
              )}
              <button type="button" className={styles.iconButton} onClick={close} aria-label="Schließen">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
          </div>
        )}

        <div className={styles.viewerArea} tabIndex={0}>
          <brick-viewer ref={attachViewer} src={src} style={{ display: "block", width: "100%", height }} />
        </div>

        <ViewerControls viewerEl={viewerEl} />

        {!open && (
          <button
            type="button"
            className={`${styles.iconButton} ${styles.expandButton}`}
            onClick={() => setOpen(true)}
            aria-label="Vergrößern"
          >
            <span className="material-symbols-outlined">open_in_full</span>
          </button>
        )}
      </div>
    </div>
  );
}
