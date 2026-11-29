import localFont from 'next/font/local';
import { Source_Serif_4 } from 'next/font/google';

export const sans = localFont({
  src: [
    {
      path: '../public/fonts/Inter-roman.latin.var.woff2',
      style: 'normal',
    },
    {
      path: '../public/fonts/Inter-italic.latin.var.woff2',
      style: 'italic',
    },
  ],
  variable: '--font-sans',
  display: 'swap',
});

export const serif = Source_Serif_4({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  variable: '--font-serif',
  display: 'swap',
});
