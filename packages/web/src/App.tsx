import { PRODUCT_NAME } from '@gt7/shared';
import { useEffect, useRef } from 'react';
import { animateStep, Carousel } from './components/Carousel.tsx';
import {
  Dots,
  EdgeArrows,
  LockButton,
  Notices,
  OverlayHeader,
  SourceBadge,
} from './components/Chrome.tsx';
import { ConsolePanelHost } from './components/ConsoleLink.tsx';
import { LapPopup } from './components/LapPopup.tsx';
import { LayoutEditor } from './components/LayoutEditor.tsx';
import { LiveContextBar } from './components/LiveContextBar.tsx';
import { EngineerHudButton, LiveEngineer } from './components/LiveEngineer.tsx';
import { LiveMenuSheet, MenuButton } from './components/LiveMenu.tsx';
import { PreRaceScreen } from './components/PreRaceScreen.tsx';
import { StatusLayer } from './components/StatusLayer.tsx';
import { useGestures } from './components/useGestures.ts';
import { ViewPicker } from './components/ViewPicker.tsx';
import type { GestureOutput } from './lib/gestures.ts';
import {
  closeLayoutEditor,
  closeMenu,
  closePicker,
  cycleDeltaReference,
  openHelpMenu,
  openPicker,
  setLocked,
  showOverlay,
  toggleMenu,
} from './state/actions.ts';
import { handleDoubleTapOverride } from './state/gestureOverride.ts';
import { useUi } from './state/uiStore.ts';

function onGesture(g: GestureOutput): void {
  const s = useUi.getState();
  if (s.pickerOpen || s.menuOpen || s.layoutEditorOpen || s.profile.locked || s.connectionPanelOpen)
    return;
  if (g === 'tap') showOverlay();
  else if (g === 'doubleTap') {
    if (!handleDoubleTapOverride()) cycleDeltaReference();
  } else if (g === 'longPress') openPicker();
}

function onKey(e: KeyboardEvent): void {
  if (
    e.target instanceof HTMLElement &&
    e.target.closest('input, textarea, select, [role="dialog"]')
  )
    return;
  if (
    (e.key === 'Enter' || e.key === ' ') &&
    e.target instanceof HTMLElement &&
    e.target.closest('button, a[href]')
  )
    return;
  const s = useUi.getState();
  if (e.key === 'Escape') {
    if (s.layoutEditorOpen) closeLayoutEditor();
    else if (s.menuOpen) closeMenu();
    else if (s.pickerOpen) closePicker();
    return;
  }
  if (s.onboarding === 'active' || s.connectionPanelOpen) return;
  if (
    e.key === '?' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !s.pickerOpen &&
    !s.layoutEditorOpen
  ) {
    openHelpMenu();
    return;
  }
  if (e.key.toLowerCase() === 'm' && !s.pickerOpen && !s.layoutEditorOpen) {
    toggleMenu();
    return;
  }
  if (s.pickerOpen || s.menuOpen || s.layoutEditorOpen) return;
  if (e.key.toLowerCase() === 'l') {
    setLocked(!s.profile.locked);
    return;
  }
  if (s.profile.locked) return;
  if (e.key === 'ArrowRight') animateStep(1);
  else if (e.key === 'ArrowLeft') animateStep(-1);
  else if (e.key === 'Enter') openPicker();
  else if (e.key.toLowerCase() === 'd') cycleDeltaReference();
  else if (e.key === ' ') showOverlay();
}

export function App() {
  const rootRef = useRef<HTMLDivElement>(null);
  const locked = useUi((s) => s.profile.locked);
  const preRace = useUi((s) => s.liveState === 'replay' && !s.showReplayTelemetry);
  useGestures(rootRef, onGesture);

  useEffect(() => {
    document.title = PRODUCT_NAME;
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="app"
      ref={rootRef}
      data-locked={locked ? '1' : '0'}
      data-prerace={preRace ? '1' : '0'}
    >
      <Carousel />
      {preRace && <PreRaceScreen />}
      <StatusLayer />
      <OverlayHeader />
      <EdgeArrows />
      <LiveContextBar />
      {/* One bottom bar in the flow: the views end where it begins, so nothing covers a number. */}
      <div className="live-footer">
        <SourceBadge />
        <LiveEngineer />
        <Dots />
        <div className="live-controls" data-no-gesture>
          <EngineerHudButton />
          <MenuButton />
          <LockButton />
        </div>
      </div>
      <LapPopup />
      <Notices />
      <LiveMenuSheet />
      <ViewPicker />
      <LayoutEditor />
      <ConsolePanelHost />
    </div>
  );
}
