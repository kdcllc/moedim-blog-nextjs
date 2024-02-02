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
            <img src="https://shynet.kingdavidconsulting.com/ingress/c3fee6ca-0559-4afc-bc81-49c63b4de30b/pixel.gif"/>
        </noscript>
        <script defer src="https://shynet.kingdavidconsulting.com/ingress/c3fee6ca-0559-4afc-bc81-49c63b4de30b/script.js"></script>
        
        <iframe src="https://web.powerva.microsoft.com/environments/Default-97ceb2e5-d017-46b3-b5f7-7537b8d24ffa/bots/Default_moedimCopilot/webchat?__version__=2"  
            style={{ 
        width: '300px', 
        height: '400px', 
        position: 'fixed', 
        right: '0px', 
        bottom: '0px' 
    }}></iframe>
        </body>
    </html>
  );
}
