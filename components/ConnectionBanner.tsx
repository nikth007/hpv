'use client';

import { WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';

// Spoke sites lose connectivity often. Telling the coordinator before they fill in
// a form is far cheaper than telling them after the save fails.
export default function ConnectionBanner() {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="offline-banner no-print" role="status">
      <WifiOff size={16} aria-hidden="true" />
      <span>No internet connection. Anything you save now will not reach the server — reconnect before saving.</span>
    </div>
  );
}
