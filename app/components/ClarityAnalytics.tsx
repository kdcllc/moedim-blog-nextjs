'use client';

import { useEffect } from 'react';
import Clarity from '@microsoft/clarity';

export default function ClarityAnalytics() {
  useEffect(() => {
    if (typeof window !== 'undefined') {
      Clarity.init('ufyd3xdx55');
    }
  }, []);

  return null;
}
