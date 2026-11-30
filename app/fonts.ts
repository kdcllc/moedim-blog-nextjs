import localFont from 'next/font/local';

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

export const serif = localFont({
  src: [
    {
      path: '../public/fonts/SourceSerif4-roman.var.woff2',
      style: 'normal',
      weight: '200 900',
    },
    {
      path: '../public/fonts/SourceSerif4-italic.var.woff2',
      style: 'italic',
      weight: '200 900',
    },
  ],
  adjustFontFallback: 'Times New Roman',
  variable: '--font-serif',
  display: 'swap',
});
