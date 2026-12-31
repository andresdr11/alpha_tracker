import type { Metadata, Viewport } from "next";
import { Space_Grotesk, DM_Sans, Hanken_Grotesk } from "next/font/google";
import "./globals.css";
import "./movil.css";
import "./orbita.css";
import { SCRIPT_SIDEBAR } from "@/lib/sidebar-script";
import PaletaProvider from "@/components/PaletaProvider";
import Cielo from "@/components/movil/Cielo";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// La fuente de TODA la vista movil (decision 0009, desde el 04/12/2026; antes Inter).
// Variable, con todos los pesos (la vista usa de 400 a 800). `preload: false` y solo
// la usa movil.css por debajo de 768px: el escritorio no descarga el fichero.
const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  preload: false,
});

export const metadata: Metadata = {
  title: "Alpha Tracker",
  description: "Your portfolio, and whether you're actually beating the market.",
  appleWebApp: {
    capable: true,
    title: "Alpha",
    // Hora en blanco sobre el cielo; la pagina pinta su propia franja bajo el reloj
    // (movil.css, `body::before`).
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  // En movil, el negro de arriba del cielo; en escritorio, el de siempre.
  themeColor: [
    { media: "(max-width: 767px)", color: "#000000" },
    { media: "(min-width: 768px)", color: "#0a0d16" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // extend under the iPhone notch; we pad with safe-area insets
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: el script del <head> añade `data-sidebar` a <html> antes de
    // que React hidrate, y React no lo conoce.
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${dmSans.variable} ${hanken.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* La preferencia del menu (plegado o no) llega a <html> ANTES del primer pintado:
            sin esto el servidor pintaba siempre el menu desplegado y saltaba al hidratar. */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_SIDEBAR }} />
      </head>
      <body className="min-h-full">
        {/* La paleta de comandos (Ctrl+K) vive aqui, no en una pagina: es la misma
            en toda la app y el atajo funciona desde cualquiera. */}
        <PaletaProvider>{children}</PaletaProvider>
        {/* El cielo de la vista movil, aqui para que no se desmonte al cambiar de pagina. */}
        <Cielo />
      </body>
    </html>
  );
}
