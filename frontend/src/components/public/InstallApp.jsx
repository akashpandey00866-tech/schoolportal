import React, { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import './install.css';

// Capture early, even if Chrome offers installation before the homepage mounts.
let deferred;
let installed = false;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferred = event;
});
window.addEventListener('appinstalled', () => {
  installed = true;
  deferred = null;
});

const standalone = window.matchMedia('(display-mode: standalone)');
const isInstalled = () => installed || standalone.matches || navigator.standalone === true;

function Instructions() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!window.isSecureContext) return <p>Open the secure HTTPS version of this site to install it.</p>;
  if (ios) return <p>Open this website in Safari. Tap Share, choose <strong>Add to Home Screen</strong>, then tap Add.</p>;
  return <>
    {/Android/i.test(navigator.userAgent)
      ? <p>In Chrome, open the three-dot menu. Choose <strong>Add to Home screen</strong> or <strong>Install app</strong> and confirm.</p>
      : <p>In Chrome, use the install icon in the address bar, or open the three-dot menu and choose <strong>Install page as app</strong> under Save and share.</p>}
    <p>If that option is missing, try a regular Chrome window or check whether School Portal is already installed.</p>
  </>;
}

export default function InstallApp() {
  const [hidden, setHidden] = useState(isInstalled);
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);

  useEffect(() => {
    const sync = () => {
      if (isInstalled()) dialog.current?.close();
      setHidden(isInstalled());
    };
    sync();
    standalone.addEventListener('change', sync);
    window.addEventListener('appinstalled', sync);
    return () => {
      standalone.removeEventListener('change', sync);
      window.removeEventListener('appinstalled', sync);
    };
  }, []);

  async function install() {
    if (!deferred) return dialog.current.showModal();
    const event = deferred;
    deferred = null;
    setBusy(true);
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') setHidden(true);
    } catch {
      dialog.current?.showModal();
    } finally { setBusy(false); }
  }

  if (hidden) return null;
  return <div className="install-app">
    <button type="button" disabled={busy} onClick={install}>
      <Download size={17} aria-hidden="true"/> Install app
    </button>
    <dialog ref={dialog} aria-labelledby="install-title">
      <div>
        <img width="48" height="48" src="/assets/school-192.png" alt=""/>
        <h2 id="install-title">Install School Portal</h2>
        <button type="button" aria-label="Close install instructions" onClick={() => dialog.current.close()}><X size={20}/></button>
      </div>
      <Instructions/>
      <p>The app needs an internet connection to access school information.</p>
    </dialog>
  </div>;
}
