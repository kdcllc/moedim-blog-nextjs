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


        <noscript>
          <img src="https://shynet.azurewebsites.net/ingress/2214bb5d-f26f-4817-8cd6-02b603964788/pixel.gif"/>
        </noscript>
        <script defer src="https://shynet.azurewebsites.net/ingress/2214bb5d-f26f-4817-8cd6-02b603964788/script.js"></script>
        
        </body>
    </html>
  );
}
