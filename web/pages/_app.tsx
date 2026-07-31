import "@/styles/globals.css";
import type {AppProps} from "next/app";
import Head from "next/head";
import {AppProvider} from "@/lib/demo/store";

const TITLE = "NARU — 인플루언서 마케팅 대금, 약속한 대로 지급됩니다";
const DESC =
  "브랜드가 대금을 먼저 넣어두고, 성과가 확인된 만큼만 컨트랙트가 자동으로 지급합니다. 브랜드는 거부할 수 없고, 남은 돈은 돌려받습니다. GIWA 위에서 동작합니다.";

export default function App({Component, pageProps}: AppProps) {
  return (
    <AppProvider>
      <Head>
        <title>{TITLE}</title>
        <meta name="description" content={DESC} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESC} />
        <meta property="og:type" content="website" />
        <link rel="icon" href="/favicon.ico" />
      </Head>
      <Component {...pageProps} />
    </AppProvider>
  );
}
