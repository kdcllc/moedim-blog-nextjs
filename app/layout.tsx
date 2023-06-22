import "../styles/globals.css";
import Footer from "./components/Footer";
import Head from "./components/Head";
import Header from "./components/Header";

export default function RootLayout({
  children
}: {
  children: React.ReactNode
}) {

  return (
    <html lang="en">
        <head>
          <Head/>
        </head>
        <body>
          <div className="mx-auto  max-w-2xl px-6">
          <Header/>
          {children}
          <Footer/>
           </div>
        </body>
    </html>
  );
}
