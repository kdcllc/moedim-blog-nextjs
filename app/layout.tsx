import "../styles/globals.css";
import Footer from "./components/Footer";
import Head from "./components/Head";
import Header from "./components/Header";
import ClarityAnalytics from "./components/ClarityAnalytics";
import ScrollToTop from "./components/ScrollToTop";

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {

  return (
    <html lang="en" suppressHydrationWarning>
        <head>
          <Head/>
          <script
            dangerouslySetInnerHTML={{
              __html: `
                (function() {
                  try {
                    var theme = localStorage.getItem('theme');
                    if (!theme) {
                      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                    }
                    if (theme === 'dark') {
                      document.documentElement.classList.add('dark');
                    }
                    document.documentElement.setAttribute('data-theme', theme);
                  } catch (e) {}
                })();
              `,
            }}
          />
        </head>
        <body>
          <ClarityAnalytics />
          <Header/>
          <main className="site-container">
            {children}
          </main>
          <Footer/>
          <ScrollToTop />
        </body>
    </html>
  );
}
